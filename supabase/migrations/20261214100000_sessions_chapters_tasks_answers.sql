-- Tutoring rebuild (#626): sessions, the chapters written for a Student with
-- the KCs each teaches, and tasks with their answers, which start here with
-- quick questions (#627 extends them). Every table holds `owner` and
-- `course_id`, goes with its Course, and a Student reads and writes only
-- their own rows. The chapter workflow writes on the admin client.

-- Chapters ------------------------------------------------------------------

create table public.chapters (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  -- Markdown with LaTeX. References to the Materials carry the Material's id:
  -- `[p. 25](<material id>#25)` and `![…](<material id>#22/1)`.
  text text not null default '' check (char_length(text) <= 200000),
  -- The text before the last change, for Undo and the marks; null before one.
  previous_text text check (char_length(previous_text) <= 200000),
  -- The Student's last question about it, and the reply.
  question text check (char_length(question) <= 4000),
  reply text check (char_length(reply) <= 20000),
  -- Counts the changes, so a change applies to the version it was made from.
  version integer not null default 0,
  status text not null default 'writing' check (
    status in ('writing', 'checking', 'checked', 'unchecked', 'failed')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, course_id)
);

comment on table public.chapters is 'A chapter written for the Student from their Materials, with its check, fix and last change. Each KC of the Course is taught in at most one (chapter_kcs).';

create index chapters_course_id_idx on public.chapters (course_id);
create index chapters_owner_idx on public.chapters (owner);

alter table public.chapters enable row level security;

create policy "Students can read their own chapters"
on public.chapters for select to authenticated
using ((select auth.uid()) = owner);

create policy "Students can add chapters to their own Courses"
on public.chapters for insert to authenticated
with check (
  (select auth.uid()) = owner
  and exists (
    select 1 from public.courses c
    where c.id = course_id and c.owner = (select auth.uid())
  )
);

create policy "Students can change their own chapters"
on public.chapters for update to authenticated
using ((select auth.uid()) = owner)
with check ((select auth.uid()) = owner);

revoke all on table public.chapters from anon, authenticated;
grant select on table public.chapters to authenticated;
grant insert (id, course_id) on table public.chapters to authenticated;
grant update (text, previous_text, question, reply, version, status, updated_at)
  on table public.chapters to authenticated;

create table public.chapter_kcs (
  chapter_id uuid not null,
  course_id uuid not null,
  kc_id uuid not null references public.kcs (id) on delete cascade,
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  -- The KC's place in the chapter, from the plan's order.
  position smallint not null,
  primary key (chapter_id, kc_id),
  foreign key (chapter_id, course_id)
    references public.chapters (id, course_id) on delete cascade,
  -- A KC is taught in at most one chapter of its Course.
  unique (course_id, kc_id)
);

comment on table public.chapter_kcs is 'The KCs a chapter teaches, in order.';

create index chapter_kcs_kc_id_idx on public.chapter_kcs (kc_id);
create index chapter_kcs_owner_idx on public.chapter_kcs (owner);

alter table public.chapter_kcs enable row level security;

create policy "Students can read their own chapter KCs"
on public.chapter_kcs for select to authenticated
using ((select auth.uid()) = owner);

-- The chapter and the KC must be the Student's own, in the same Course.
create policy "Students can link their own KCs to their own chapters"
on public.chapter_kcs for insert to authenticated
with check (
  (select auth.uid()) = owner
  and exists (
    select 1 from public.chapters ch
    where ch.id = chapter_id and ch.owner = (select auth.uid())
  )
  and exists (
    select 1 from public.kcs k
    where k.id = kc_id and k.course_id = chapter_kcs.course_id
  )
);

revoke all on table public.chapter_kcs from anon, authenticated;
grant select on table public.chapter_kcs to authenticated;
grant insert (chapter_id, course_id, kc_id, position)
  on table public.chapter_kcs to authenticated;

-- Sessions ------------------------------------------------------------------

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  -- Its chapter; null when it has none (yet).
  chapter_id uuid references public.chapters (id) on delete set null,
  -- The Student's local day it started on.
  started_on date not null,
  started_at timestamptz not null default now(),
  -- What the Student said instead of answering the quick questions.
  self_rating text check (self_rating in ('new', 'seen', 'can_do')),
  finished_at timestamptz
);

comment on table public.sessions is 'A session of studying one chapter. Where the Student stands in it is calculated, not stored.';

create index sessions_owner_idx on public.sessions (owner);
create index sessions_chapter_id_idx on public.sessions (chapter_id);
create index sessions_course_id_idx on public.sessions (course_id);
-- One open session per Course.
create unique index sessions_one_open_idx on public.sessions (course_id)
where finished_at is null;

alter table public.sessions enable row level security;

create policy "Students can read their own sessions"
on public.sessions for select to authenticated
using ((select auth.uid()) = owner);

create policy "Students can start sessions in their own Courses"
on public.sessions for insert to authenticated
with check (
  (select auth.uid()) = owner
  and exists (
    select 1 from public.courses c
    where c.id = course_id and c.owner = (select auth.uid())
  )
  and (
    chapter_id is null
    or exists (
      select 1 from public.chapters ch
      where ch.id = chapter_id and ch.course_id = sessions.course_id
    )
  )
);

create policy "Students can change their own sessions"
on public.sessions for update to authenticated
using ((select auth.uid()) = owner)
with check (
  (select auth.uid()) = owner
  and (
    chapter_id is null
    or exists (
      select 1 from public.chapters ch
      where ch.id = chapter_id and ch.course_id = sessions.course_id
    )
  )
);

revoke all on table public.sessions from anon, authenticated;
grant select on table public.sessions to authenticated;
grant insert (course_id, chapter_id, started_on, self_rating)
  on table public.sessions to authenticated;
grant update (chapter_id, self_rating, finished_at)
  on table public.sessions to authenticated;

-- Tasks ---------------------------------------------------------------------

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  -- The session it was made for; a finished session's tasks stay.
  session_id uuid references public.sessions (id) on delete set null,
  kind text not null check (kind in ('quick')),
  -- Markdown with LaTeX.
  statement text not null check (char_length(statement) between 1 and 20000),
  -- A quick question's choices, without "I don't know", which the app adds.
  choices jsonb check (choices is null or jsonb_typeof(choices) = 'array'),
  -- The index of the right choice.
  correct_choice smallint,
  created_at timestamptz not null default now(),
  check ((kind = 'quick') = (choices is not null and correct_choice is not null))
);

comment on table public.tasks is 'What the Student answers: for now a quick question, a multiple-choice question that only shapes the next chapter.';

create index tasks_owner_idx on public.tasks (owner);
create index tasks_course_id_idx on public.tasks (course_id);
create index tasks_session_id_idx on public.tasks (session_id);

alter table public.tasks enable row level security;

create policy "Students can read their own tasks"
on public.tasks for select to authenticated
using ((select auth.uid()) = owner);

revoke all on table public.tasks from anon, authenticated;
grant select on table public.tasks to authenticated;

create table public.task_kcs (
  task_id uuid not null references public.tasks (id) on delete cascade,
  kc_id uuid not null references public.kcs (id) on delete cascade,
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  primary key (task_id, kc_id)
);

comment on table public.task_kcs is 'The KCs a task tests.';

create index task_kcs_kc_id_idx on public.task_kcs (kc_id);
create index task_kcs_owner_idx on public.task_kcs (owner);
create index task_kcs_course_id_idx on public.task_kcs (course_id);

alter table public.task_kcs enable row level security;

create policy "Students can read their own task KCs"
on public.task_kcs for select to authenticated
using ((select auth.uid()) = owner);

revoke all on table public.task_kcs from anon, authenticated;
grant select on table public.task_kcs to authenticated;

-- Answers -------------------------------------------------------------------

create table public.answers (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  -- The index of the chosen choice of a quick question; null for "I don't know".
  choice smallint,
  created_at timestamptz not null default now()
);

comment on table public.answers is 'What the Student answered to a task: for now the choice of a quick question.';

create index answers_owner_idx on public.answers (owner);
create index answers_course_id_idx on public.answers (course_id);
create index answers_task_id_idx on public.answers (task_id);

alter table public.answers enable row level security;

create policy "Students can read their own answers"
on public.answers for select to authenticated
using ((select auth.uid()) = owner);

create policy "Students can answer their own tasks"
on public.answers for insert to authenticated
with check (
  (select auth.uid()) = owner
  and exists (
    select 1 from public.tasks t
    where t.id = task_id and t.course_id = answers.course_id
  )
);

revoke all on table public.answers from anon, authenticated;
grant select on table public.answers to authenticated;
grant insert (course_id, task_id, choice) on table public.answers to authenticated;
