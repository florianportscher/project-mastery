-- Mock exams (#630): a run of one old exam under real conditions. Tasks gain
-- the run they were prepared for, and whether the AI is unsure of an
-- Exercise's solution. The Student creates, starts, hands in and drops a run
-- on their session client; the workflows store its preparation and grading
-- on the admin client. `mock_exams` of the old tutoring stays, unread, until
-- the old tables go (#623).

create table public.exam_runs (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  exam_id uuid not null references public.exams (id) on delete cascade,
  minutes smallint not null check (minutes between 1 and 600),
  -- Set by the preparation workflow: when every Exercise has its task, or
  -- that the preparation failed and the run can be dropped for another.
  prepared_at timestamptz,
  preparation_failed boolean not null default false,
  -- The server's time at Start; the clock ends `minutes` later.
  started_at timestamptz,
  -- The Student's local day at Start, the day of the run's results.
  started_on date,
  handed_in_at timestamptz,
  -- When the feedback workflow finished; an answer without a judgement
  -- after it failed and can be tried again.
  graded_at timestamptz,
  created_at timestamptz not null default now(),
  check (started_at is null or prepared_at is not null),
  check ((started_at is null) = (started_on is null)),
  check (handed_in_at is null or started_at is not null),
  check (graded_at is null or handed_in_at is not null)
);

comment on table public.exam_runs is 'A Mock exam: one old exam sat on time and without help, with feedback after handing in. Its tasks are the exam''s Exercises in printed order (tasks.exam_run_id).';

create index exam_runs_owner_idx on public.exam_runs (owner);
create index exam_runs_course_id_idx on public.exam_runs (course_id);
create index exam_runs_exam_id_idx on public.exam_runs (exam_id);
-- One run per Course that isn't handed in yet.
create unique index exam_runs_one_open_idx on public.exam_runs (course_id)
where handed_in_at is null;

alter table public.exam_runs enable row level security;

create policy "Students can read their own Mock exams"
on public.exam_runs for select to authenticated
using ((select auth.uid()) = owner);

-- Only a confirmed old exam of the same Course can be sat.
create policy "Students can sit their own old exams"
on public.exam_runs for insert to authenticated
with check (
  (select auth.uid()) = owner
  and exists (
    select 1 from public.exams e
    where e.id = exam_id
      and e.course_id = exam_runs.course_id
      and e.owner = (select auth.uid())
      and e.confirmed is true
  )
);

create policy "Students can start and hand in their own Mock exams"
on public.exam_runs for update to authenticated
using ((select auth.uid()) = owner)
with check ((select auth.uid()) = owner);

-- A run that wasn't started can be dropped for another.
create policy "Students can drop their own Mock exams before the start"
on public.exam_runs for delete to authenticated
using ((select auth.uid()) = owner and started_at is null);

revoke all on table public.exam_runs from anon, authenticated;
grant select, delete on table public.exam_runs to authenticated;
grant insert (course_id, exam_id, minutes) on table public.exam_runs to authenticated;
grant update (started_at, started_on, handed_in_at)
  on table public.exam_runs to authenticated;

-- Tasks ---------------------------------------------------------------------

alter table public.tasks
  -- The Mock exam it was prepared for; a dropped run's tasks stay, so a
  -- later run of the exam uses them again.
  add column exam_run_id uuid references public.exam_runs (id) on delete set null,
  -- Why the AI is unsure of a Mock exam task's solution: its two solutions
  -- still differ. Null when it is sure.
  add column unsure text check (char_length(unsure) <= 2000);

create index tasks_exam_run_id_idx on public.tasks (exam_run_id);
