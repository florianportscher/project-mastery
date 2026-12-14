-- A study session from start to end (#628). Sessions gain the Student's
-- rating and their own question, tasks gain the kind `own` (an exercise the
-- Student sent as a photo) and whether a task comes from earlier days, and a
-- developer flag can name a session. `session_preparations` guards the one
-- workflow per Course that prepares what the next step needs, as
-- `knowledge_map_builds` guards the map build.

-- Sessions ------------------------------------------------------------------

alter table public.sessions
  -- The Student's rating of the session from 1 to 5, and a short note.
  add column rating smallint check (rating between 1 and 5),
  add column rating_note text check (char_length(rating_note) <= 1000),
  -- The Student's own question the session's chapter answers; null for a
  -- session from the plan.
  add column question text check (char_length(question) <= 4000);

grant insert (question) on table public.sessions to authenticated;
grant update (rating, rating_note) on table public.sessions to authenticated;

-- Tasks ---------------------------------------------------------------------

alter table public.tasks drop constraint tasks_kind_check;
alter table public.tasks add constraint tasks_kind_check
  check (kind in ('quick', 'exercise', 'new', 'short', 'own'));

-- A task the session brings from earlier days: due KCs, or one that needs
-- another look. The others are a session's chapter tasks, the task instead
-- of a chapter, and own tasks.
alter table public.tasks
  add column earlier boolean not null default false;

-- An own task is stored at once with the exercise as the Student sent it;
-- the preparation adds its steps and solution later.
create policy "Students can add their own exercises to their own sessions"
on public.tasks for insert to authenticated
with check (
  (select auth.uid()) = owner
  and kind = 'own'
  and steps is null
  and exists (
    select 1 from public.sessions s
    where s.id = session_id
      and s.owner = (select auth.uid())
      and s.course_id = tasks.course_id
  )
);

-- Developer flags -----------------------------------------------------------

alter table public.developer_flags
  add column session_id uuid references public.sessions (id) on delete set null;

comment on column public.developer_flags.session_id is 'The flagged session; null for a Chat or a map build.';

create index developer_flags_session_id_idx on public.developer_flags (session_id);

-- Preparation ---------------------------------------------------------------

-- One row per Course whose sessions were ever prepared.
create table public.session_preparations (
  course_id uuid primary key references public.courses (id) on delete cascade,
  owner uuid not null references public.profiles (id) on delete cascade,
  status text not null check (status in ('preparing', 'done', 'failed')),
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

comment on table public.session_preparations is 'The state of a Course''s last preparation of what its session needs next. Written by queue_session_preparation, record_session_preparation_start_failure and the preparation workflow only.';

create index session_preparations_owner_idx on public.session_preparations (owner);

alter table public.session_preparations enable row level security;

create policy "Students can read their own preparations"
on public.session_preparations for select to authenticated
using ((select auth.uid()) = owner);

revoke all on table public.session_preparations from anon, authenticated;
grant select on table public.session_preparations to authenticated;

-- Moves the signed-in Student's Course to `preparing` and says whether it
-- did: when no preparation runs, or the running one started more than 15
-- minutes ago and is taken as lost. The conditional upsert lets only one of
-- two concurrent calls through, so the caller starts one workflow.
create function public.queue_session_preparation(course_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with course as (
    select c.id, c.owner
    from public.courses as c
    where c.id = queue_session_preparation.course_id
      and c.owner = (select auth.uid())
  ),
  queued as (
    insert into public.session_preparations as p (course_id, owner, status)
    select id, owner, 'preparing' from course
    on conflict (course_id) do update
    set status = 'preparing', started_at = now(), finished_at = null
    where p.status <> 'preparing'
      or p.started_at < now() - interval '15 minutes'
    returning p.course_id
  )
  select exists (select 1 from queued);
$$;

comment on function public.queue_session_preparation(uuid) is 'Starts preparing the next step of the caller''s Course if no preparation runs; true when it did.';

-- Fails the signed-in Student's running preparation after the server's
-- `start()` of its workflow failed; true when it did.
create function public.record_session_preparation_start_failure(course_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with failed as (
    update public.session_preparations
    set status = 'failed', finished_at = now()
    where course_id = record_session_preparation_start_failure.course_id
      and owner = (select auth.uid())
      and status = 'preparing'
    returning course_id
  )
  select exists (select 1 from failed);
$$;

comment on function public.record_session_preparation_start_failure(uuid) is 'Fails the caller''s running preparation whose workflow could not start; true when it did.';

revoke execute on function public.queue_session_preparation(uuid) from public, anon;
grant execute on function public.queue_session_preparation(uuid) to authenticated;
revoke execute on function public.record_session_preparation_start_failure(uuid) from public, anon;
grant execute on function public.record_session_preparation_start_failure(uuid) to authenticated;
