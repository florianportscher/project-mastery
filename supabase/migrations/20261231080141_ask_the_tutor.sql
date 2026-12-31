-- Asking the tutor anything about a topic, beside the work on it
-- (docs/rebuild.md).

-- 1. A conversation per topic ----------------------------------------------

alter table public.sessions drop constraint sessions_kind_check;
alter table public.sessions add constraint sessions_kind_check
  check (kind in ('briefing', 'topic', 'question'));
alter table public.sessions drop constraint sessions_topic_has_step_check;
alter table public.sessions
  add constraint sessions_has_topic_check check ((kind = 'briefing') = (topic is null)),
  add constraint sessions_has_step_check check ((kind = 'topic') = (step is not null));

comment on table public.sessions is 'A piece of work of a Student with the tutor: the briefing, in which they plan the Course, once per Course; learning a topic, once per topic; and what they ask about a topic, one conversation per topic.';
comment on column public.sessions.topic is 'The id of the topic in map.json, such as t3; null for the briefing.';

-- The question that opens the conversation.
grant insert (chat) on table public.sessions to authenticated;

-- 2. Solved with help -------------------------------------------------------

alter table public.sessions drop constraint sessions_step_check;
alter table public.sessions add constraint sessions_step_check
  check (step in ('try', 'chapter', 'read', 'helped', 'solved'));
comment on column public.sessions.step is 'Of a topic session: try (a task before the chapter), chapter (it is written or being read), read (the Student has read it), helped (they solved a task after asking the tutor while it was open) or solved (they solved a task without help).';

alter table public.tasks add column helped boolean not null default false;
comment on column public.tasks.helped is 'Whether the Student asked the tutor something while the task was open. Solving it doesn''t finish the topic then.';
grant select (helped), update (helped) on table public.tasks to authenticated;

-- 3. Clearing what was learned ----------------------------------------------

create or replace function public.clear_course_data(course_id uuid, what text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_course uuid;
begin
  if what is null or what not in ('learning', 'plan', 'topics', 'preparation', 'reading', 'record') then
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

  delete from public.tasks as t where t.course_id = v_course;
  delete from public.sessions as s
  where s.course_id = v_course and (s.kind <> 'briefing' or what <> 'learning');
  delete from public.course_files as f
  where f.course_id = v_course
    and case what
      when 'learning' then f.name like 'chapters/%'
      when 'plan' then f.name = 'plan.json' or f.name like 'chapters/%'
      -- The lists of what the Materials hold stay for the next preparation.
      when 'topics' then f.name not like 'answers/outline/%'
      else true
    end;
  if what in ('learning', 'plan') then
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
