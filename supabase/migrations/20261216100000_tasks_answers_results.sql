-- Tasks with help, feedback, levels and dates (#627). Tasks gain the real
-- and the AI's kinds with their steps, answers gain what the Student wrote or
-- sent and how it was judged, and `results` holds one verdict per KC of an
-- answer. Levels and dates are calculated from `results`, never stored.

-- Tasks ---------------------------------------------------------------------

alter table public.tasks drop constraint tasks_kind_check;
alter table public.tasks add constraint tasks_kind_check
  check (kind in ('quick', 'exercise', 'new', 'short'));

alter table public.tasks
  -- The Exercise an `exercise` task uses as printed, or a `new` one's model.
  add column exercise_id uuid references public.exercises (id) on delete set null,
  -- References of the pictures that belong to it: `<material id>#page/picture`.
  add column pictures jsonb check (pictures is null or jsonb_typeof(pictures) = 'array'),
  -- The solution in steps, each with its KC and what an answer must show.
  add column steps jsonb check (steps is null or jsonb_typeof(steps) = 'array'),
  add column solution text check (char_length(solution) <= 40000),
  -- The final answers code can compare; empty when there are none.
  add column final_answers jsonb check (
    final_answers is null or jsonb_typeof(final_answers) = 'array'
  );

create index tasks_exercise_id_idx on public.tasks (exercise_id);

comment on table public.tasks is 'What the Student answers: a quick question, an Exercise as printed, a new task by the AI, or a handful of short questions.';

-- Answers -------------------------------------------------------------------

alter table public.answers
  add column text text check (char_length(text) <= 40000),
  -- Storage paths in `course-files` of the photos; deleted with the session.
  add column photos jsonb check (photos is null or jsonb_typeof(photos) = 'array'),
  -- What the AI read from the photos; the Student may correct it.
  add column read text check (char_length(read) <= 40000),
  -- The hints, side questions and steps given away.
  add column help jsonb check (help is null or jsonb_typeof(help) = 'array'),
  -- The judgement of each step, before and after the correction.
  add column judgement jsonb check (judgement is null or jsonb_typeof(judgement) = 'array'),
  add column correction text check (char_length(correction) <= 40000),
  add column corrected_judgement jsonb check (
    corrected_judgement is null or jsonb_typeof(corrected_judgement) = 'array'
  ),
  add unique (id, course_id);

comment on table public.answers is 'What the Student answered to a task: a quick question''s choice, or the text, photos, help and judgement of a task.';

grant insert (text, photos) on table public.answers to authenticated;

-- Results -------------------------------------------------------------------

create table public.results (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_id uuid not null,
  answer_id uuid not null,
  kc_id uuid not null references public.kcs (id) on delete cascade,
  verdict text not null check (
    verdict in ('right', 'slip', 'with_help', 'wrong', 'open', 'untestable')
  ),
  -- The Student's local day of the answer.
  day date not null,
  -- What went wrong, in one line.
  mistake text check (char_length(mistake) <= 500),
  -- "That's not right": the verdict no longer counts.
  disputed boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (answer_id, course_id)
    references public.answers (id, course_id) on delete cascade
);

comment on table public.results is 'One verdict per KC of an answer. Only added to; a dispute sets its flag. Levels and dates are calculated from it.';

create index results_course_kc_idx on public.results (course_id, kc_id, created_at);
create index results_answer_id_idx on public.results (answer_id);
create index results_kc_id_idx on public.results (kc_id);
create index results_owner_idx on public.results (owner);

alter table public.results enable row level security;

create policy "Students can read their own results"
on public.results for select to authenticated
using ((select auth.uid()) = owner);

create policy "Students can add results to their own answers"
on public.results for insert to authenticated
with check (
  (select auth.uid()) = owner
  and exists (
    select 1 from public.answers a
    where a.id = answer_id and a.owner = (select auth.uid())
  )
  and exists (
    select 1 from public.kcs k
    where k.id = kc_id and k.course_id = results.course_id
  )
);

create policy "Students can dispute their own results"
on public.results for update to authenticated
using ((select auth.uid()) = owner)
with check ((select auth.uid()) = owner);

revoke all on table public.results from anon, authenticated;
grant select on table public.results to authenticated;
grant insert (course_id, answer_id, kc_id, verdict, day, mistake)
  on table public.results to authenticated;
grant update (disputed) on table public.results to authenticated;
