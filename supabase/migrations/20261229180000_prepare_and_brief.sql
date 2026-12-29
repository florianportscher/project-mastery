-- Preparing a Course and planning it with the tutor. What the tutor knows
-- about a Course is a few plain texts, one row per file, as in the prototype
-- (docs/rebuild.md).

-- 1. Files ----------------------------------------------------------------

create table public.course_files (
  course_id uuid not null references public.courses (id) on delete cascade,
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (name ~ '^[a-z0-9][a-z0-9./-]{0,99}$'),
  content text not null check (octet_length(content) <= 4000000),
  updated_at timestamptz not null default now(),
  primary key (course_id, name)
);

comment on table public.course_files is 'The memory of a Course as plain texts: outline.json (what the Materials hold), toc.md (the topics) and plan.json (what the Student confirmed).';

create index course_files_owner_idx on public.course_files (owner);

create trigger course_files_set_updated_at
before update on public.course_files
for each row execute function private.set_updated_at();

alter table public.course_files enable row level security;

create policy "Students can read the files of their own courses"
on public.course_files for select to authenticated
using ((select auth.uid()) = owner);

create policy "Students can update the files of their own courses"
on public.course_files for update to authenticated
using ((select auth.uid()) = owner)
with check ((select auth.uid()) = owner);

revoke all on table public.course_files from anon, authenticated;
grant select on table public.course_files to authenticated;
grant update (content) on table public.course_files to authenticated;

-- 2. The preparation of a Course ------------------------------------------

create table public.preparations (
  course_id uuid primary key references public.courses (id) on delete cascade,
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  status text not null default 'running' check (status in ('running', 'ready', 'failed')),
  progress text check (char_length(progress) <= 200),
  failure text check (char_length(failure) <= 500),
  attempt integer not null default 1,
  heartbeat_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

comment on table public.preparations is 'How far the preparation of a Course is: one row per Course, from the Student''s press on Prepare.';
comment on column public.preparations.attempt is 'Counts the starts. A workflow of an earlier attempt changes nothing any more.';
comment on column public.preparations.heartbeat_at is 'When the workflow last worked on it. A running one untouched for 15 minutes counts as failed.';

create index preparations_owner_idx on public.preparations (owner);

alter table public.preparations enable row level security;

create policy "Students can read their own preparations"
on public.preparations for select to authenticated
using ((select auth.uid()) = owner);

create policy "Students can prepare their own courses"
on public.preparations for insert to authenticated
with check (
  (select auth.uid()) = owner
  and exists (
    select 1 from public.courses
    where courses.id = preparations.course_id and courses.owner = (select auth.uid())
  )
);

create policy "Students can start their own preparations again"
on public.preparations for update to authenticated
using ((select auth.uid()) = owner)
with check ((select auth.uid()) = owner);

revoke all on table public.preparations from anon, authenticated;
grant select on table public.preparations to authenticated;
grant insert (course_id) on table public.preparations to authenticated;
grant update (status, progress, failure, attempt, heartbeat_at) on table public.preparations to authenticated;

-- 3. Sessions with the tutor ----------------------------------------------

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('briefing')),
  turn integer not null default 1,
  working boolean not null default true,
  heartbeat_at timestamptz not null default now(),
  messages jsonb not null check (jsonb_typeof(messages) = 'array'),
  chat jsonb not null default '[]' check (jsonb_typeof(chat) = 'array'),
  created_at timestamptz not null default now(),
  unique (course_id, kind)
);

comment on table public.sessions is 'A conversation of a Student with the tutor. The briefing, in which they plan the Course, is one per Course.';
comment on column public.sessions.turn is 'Counts what the Student sent. A reply to an earlier turn changes nothing any more.';
comment on column public.sessions.working is 'True while the tutor replies. Untouched for 5 minutes, the reply counts as failed.';
comment on column public.sessions.messages is 'What the model gets, only ever appended to, so its beginning stays in the provider''s cache.';
comment on column public.sessions.chat is 'What the Student sees: [{ from: student, tutor or app, text }].';

create index sessions_owner_idx on public.sessions (owner);

alter table public.sessions enable row level security;

create policy "Students can read their own sessions"
on public.sessions for select to authenticated
using ((select auth.uid()) = owner);

create policy "Students can open sessions in their own courses"
on public.sessions for insert to authenticated
with check (
  (select auth.uid()) = owner
  and exists (
    select 1 from public.courses
    where courses.id = sessions.course_id and courses.owner = (select auth.uid())
  )
);

create policy "Students can write in their own sessions"
on public.sessions for update to authenticated
using ((select auth.uid()) = owner)
with check ((select auth.uid()) = owner);

revoke all on table public.sessions from anon, authenticated;
grant select on table public.sessions to authenticated;
grant insert (course_id, kind, messages) on table public.sessions to authenticated;
grant update (turn, working, heartbeat_at, messages, chat) on table public.sessions to authenticated;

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
    'reply_requested', 'plan_confirmed'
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
