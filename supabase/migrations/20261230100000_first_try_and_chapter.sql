-- Learning a topic: a first try at a task, then a chapter written for this
-- Student (docs/rebuild.md, step 3.2).

-- 1. A session per topic ---------------------------------------------------

alter table public.sessions drop constraint sessions_kind_check;
alter table public.sessions add constraint sessions_kind_check check (kind in ('briefing', 'topic'));
alter table public.sessions alter column messages set default '[]';
alter table public.sessions
  add column topic text check (topic ~ '^t[0-9]{1,4}$'),
  add column step text check (step in ('try', 'chapter', 'read', 'solved')),
  add column progress text check (char_length(progress) <= 200),
  add column failure text check (char_length(failure) <= 500),
  add constraint sessions_topic_has_step_check check ((kind = 'topic') = (topic is not null and step is not null));

-- Still one briefing for each Course, since two nulls count as the same.
alter table public.sessions drop constraint sessions_course_id_kind_key;
alter table public.sessions add constraint sessions_course_id_kind_topic_key
  unique nulls not distinct (course_id, kind, topic);

comment on table public.sessions is 'A piece of work of a Student with the tutor: the briefing, in which they plan the Course, once per Course, and learning a topic, once per topic.';
comment on column public.sessions.turn is 'Counts what the Student sent or asked for. Work on an earlier turn changes nothing any more.';
comment on column public.sessions.working is 'True while the tutor works on the turn. Untouched for 5 minutes, it counts as failed.';
comment on column public.sessions.topic is 'Of a topic session the id in toc.md, such as t3.';
comment on column public.sessions.step is 'Of a topic session: try (a task before the chapter), chapter (it is written or being read), read (the Student has read it) or solved (they solved a task without help).';
comment on column public.sessions.progress is 'What the tutor does now, while working.';
comment on column public.sessions.failure is 'Why the last work ended without a result.';

grant insert (topic, step) on table public.sessions to authenticated;
grant update (step, progress, failure) on table public.sessions to authenticated;

-- 2. Tasks -----------------------------------------------------------------

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  owner uuid not null references public.profiles (id) on delete cascade,
  topic text not null check (topic ~ '^t[0-9]{1,4}$'),
  kind text not null check (kind in ('try')),
  text text not null check (char_length(text) between 1 and 20000),
  source text check (char_length(source) <= 300),
  material_ids uuid[] not null default '{}',
  solution text not null check (char_length(solution) <= 40000),
  created_at timestamptz not null default now(),
  answer text check (char_length(answer) between 1 and 10000),
  answered_at timestamptz,
  verdict text check (verdict in ('correct', 'wrong', 'unclear')),
  mistake text check (char_length(mistake) <= 4000),
  feedback text check (char_length(feedback) <= 4000),
  check ((answer is null) = (answered_at is null)),
  check (verdict is null or answer is not null)
);

comment on table public.tasks is 'Every task the tutor gave, with the answer and its verdict. The dates of reviews and all statistics come from here.';
comment on column public.tasks.kind is 'try: before the chapter of its topic.';
comment on column public.tasks.source is 'The exercise of the Materials it was copied from, or null for a new one.';
comment on column public.tasks.material_ids is 'The Materials it was made from. When the Student keeps one of them for the end later, the task is neither shown nor used any more.';
comment on column public.tasks.solution is 'Made by the AI before the Student sees the task. Not readable for them.';
comment on column public.tasks.verdict is 'unclear: the check could not tell. Such an answer counts as not solved.';
comment on column public.tasks.mistake is 'What was wrong, for the tutor. It can give the solution away, so the Student cannot read it.';

create index tasks_course_id_idx on public.tasks (course_id);
create index tasks_owner_idx on public.tasks (owner);

alter table public.tasks enable row level security;

create policy "Students can read their own tasks"
on public.tasks for select to authenticated
using ((select auth.uid()) = owner);

create policy "Students can answer their own open tasks"
on public.tasks for update to authenticated
using ((select auth.uid()) = owner and answer is null)
with check ((select auth.uid()) = owner);

revoke all on table public.tasks from anon, authenticated;
grant select (id, course_id, owner, topic, kind, text, source, material_ids, created_at, answer, answered_at, verdict, feedback)
on table public.tasks to authenticated;
grant update (answer, answered_at) on table public.tasks to authenticated;

-- 3. Clearing what was learned ---------------------------------------------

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
  where s.course_id = v_course and (s.kind = 'topic' or what <> 'learning');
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

comment on function public.clear_course_data(uuid, text) is 'Deletes data of the caller''s Course, for developers only: what was learned (chapters, tasks and topic sessions); also the plan with its briefing; also the topics; also everything a preparation stored; also what was read of the Materials; or the record of AI calls and events. Files and costs stay. Returns cleared, busy, reading (a Material is being read) or not_found.';
comment on table public.course_files is 'The memory of a Course as plain texts: outline.json (what the Materials hold), toc.md (the topics), plan.json (what the Student confirmed) and under chapters/ the chapters written for them. Under answers/ are the answers of the preparation''s AI calls, so that a later one asks only for what is new.';

-- 4. Events a Student causes ----------------------------------------------

drop policy "Students can add their own events" on public.events;
create policy "Students can add their own events"
on public.events for insert to authenticated
with check (
  (select auth.uid()) = owner
  and type in (
    'course_created', 'course_renamed', 'course_deleted',
    'material_uploaded', 'material_renamed', 'material_moved',
    'material_opened', 'material_deleted', 'parse_requested',
    'preparation_requested', 'briefing_opened', 'message_sent',
    'reply_requested', 'plan_confirmed',
    'topic_opened', 'task_answered', 'try_skipped', 'chapter_requested',
    'passage_marked', 'chapter_read', 'topic_retried'
  )
  and (
    material_id is null
    or exists (
      select 1 from public.materials
      where materials.id = events.material_id
        and materials.owner = (select auth.uid())
        and materials.course_id = events.course_id
    )
  )
  and (
    course_id is null
    or exists (
      select 1 from public.courses
      where courses.id = events.course_id and courses.owner = (select auth.uid())
    )
  )
);
