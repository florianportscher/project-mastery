-- Lets a developer take their own Course back to an earlier state, to run a
-- part of the app again while looking for a mistake.

-- A cleared preparation keeps its row and so its count of attempts: a workflow
-- that was stuck and wakes up later must not take a new attempt for its own.
alter table public.preparations drop constraint preparations_status_check;
alter table public.preparations add constraint preparations_status_check
  check (status in ('running', 'ready', 'failed', 'cleared'));

create function public.clear_course_data(course_id uuid, what text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_course uuid;
begin
  if what is null or what not in ('plan', 'topics', 'preparation', 'reading', 'record') then
    raise exception 'Unknown data to clear: %', what using errcode = '22023';
  end if;

  -- The lock keeps a second press waiting until this one is done.
  select c.id into v_course
  from public.courses as c
  join public.profiles as p on p.id = c.owner
  where c.id = clear_course_data.course_id
    and c.owner = (select auth.uid())
    and p.developer
  for update of c;
  if v_course is null then
    return 'not_found';
  end if;

  if what = 'record' then
    delete from public.ai_call_contents as a where a.course_id = v_course;
    delete from public.events as e where e.course_id = v_course;
    return 'cleared';
  end if;

  -- Work under way would write into what was just cleared. The times are those
  -- after which the app counts each kind of work as dead.
  if exists (
    select 1 from public.preparations as p
    where p.course_id = v_course and p.status = 'running'
      and p.heartbeat_at > now() - interval '15 minutes'
  ) or exists (
    select 1 from public.sessions as s
    where s.course_id = v_course and s.working
      and s.heartbeat_at > now() - interval '5 minutes'
  ) then
    return 'busy';
  end if;
  -- Also one that seems dead: it has no count of attempts, and waking up later
  -- it would read only the pages it still lacked.
  if what = 'reading' and exists (
    select 1 from public.materials as m
    where m.course_id = v_course
      and m.parse_status in ('queued', 'parsing')
      and not m.parse_start_failed
  ) then
    return 'reading';
  end if;

  delete from public.sessions as s where s.course_id = v_course;
  delete from public.course_files as f
  where f.course_id = v_course
    and case what
      when 'plan' then f.name = 'plan.json'
      -- The lists of what the Materials hold stay for the next preparation.
      when 'topics' then f.name not like 'answers/outline/%'
      else true
    end;
  if what = 'plan' then
    return 'cleared';
  end if;

  update public.preparations as p
  set status = 'cleared', progress = null, failure = null
  where p.course_id = v_course;
  if what = 'reading' then
    delete from public.chunks as k where k.course_id = v_course;
    delete from public.material_pages as g
    using public.materials as m
    where m.course_id = v_course and g.material_id = m.id;
    update public.materials as m
    set
      parse_status = 'not_parsed',
      parse_failure = null,
      parse_start_failed = false,
      pages_total = null,
      pages_done = 0,
      language = null,
      notes = null
    where m.course_id = v_course;
  end if;
  return 'cleared';
end;
$$;

comment on function public.clear_course_data(uuid, text) is 'Deletes data of the caller''s Course, for developers only: the plan with its briefing; also the topics; also everything a preparation stored; also what was read of the Materials; or the record of AI calls and events. Files and costs stay. Returns cleared, busy, reading (a Material is being read) or not_found.';
revoke execute on function public.clear_course_data(uuid, text) from public, anon;
grant execute on function public.clear_course_data(uuid, text) to authenticated;

comment on column public.materials.parse_status is 'Written by queue_material_parse, clear_course_data and the parse workflow only.';
comment on table public.course_files is 'The memory of a Course as plain texts: outline.json (what the Materials hold), toc.md (the topics) and plan.json (what the Student confirmed). Under answers/ are the answers of the preparation''s AI calls, so that a later one asks only for what is new.';
