-- The record of what the app does (ADR 0012): each AI call with everything it
-- was sent and answered, and each thing a Student did or the code decided.
-- What belongs to one piece of work, such as the parse of a Material, shares
-- its run_id.

-- 1. AI calls -------------------------------------------------------------

alter table public.ai_usage
  add column course_id uuid references public.courses (id) on delete set null,
  add column run_kind text check (char_length(run_kind) between 1 and 50),
  add column run_id uuid,
  add column effort text check (char_length(effort) between 1 and 20),
  add column prompt_version text check (char_length(prompt_version) between 1 and 64),
  add column app_commit text check (char_length(app_commit) between 1 and 64),
  add column reasoning_tokens integer not null default 0 check (reasoning_tokens >= 0),
  add column gateway_cost_usd numeric check (gateway_cost_usd >= 0),
  add column finish_reason text check (char_length(finish_reason) between 1 and 50),
  add column failure text check (char_length(failure) between 1 and 2000),
  add column finished_at timestamptz;

comment on table public.ai_usage is 'One record per AI call made for a Student, with its tokens and cost in USD. Counts against the Daily limit and the Course limit. Written with an estimate when the call starts, and with the real numbers when it ends.';
comment on column public.ai_usage.run_id is 'The piece of work the call belongs to, of the kind in run_kind: for a parse, the Material.';
comment on column public.ai_usage.prompt_version is 'The first characters of the SHA-256 of the call''s instructions.';
comment on column public.ai_usage.cost_usd is 'Priced from the app''s own price table.';
comment on column public.ai_usage.gateway_cost_usd is 'What AI Gateway says the call cost, to compare with cost_usd. Null when it said nothing.';
comment on column public.ai_usage.estimated is 'True while the call runs, when only its input is estimated, and for one that ended without reporting its tokens.';
comment on column public.ai_usage.finished_at is 'Null while the call runs, and for good when its process died. Records before 29 December 2026 have none either.';

create index ai_usage_course_id_idx on public.ai_usage (course_id);

create table public.ai_call_contents (
  call_id uuid primary key references public.ai_usage (id) on delete cascade,
  owner uuid not null references public.profiles (id) on delete cascade,
  course_id uuid references public.courses (id) on delete cascade,
  material_id uuid references public.materials (id) on delete cascade,
  request jsonb not null check (jsonb_typeof(request) = 'object'),
  response jsonb check (jsonb_typeof(response) = 'object')
);

comment on table public.ai_call_contents is 'What an AI call was sent and what it answered, without the bytes of files. Goes with its Material or Course; the call''s cost stays in ai_usage. Holds solutions, so Students cannot read it.';

create index ai_call_contents_owner_idx on public.ai_call_contents (owner);
create index ai_call_contents_course_id_idx on public.ai_call_contents (course_id);
create index ai_call_contents_material_id_idx on public.ai_call_contents (material_id);

alter table public.ai_call_contents enable row level security;

revoke all on table public.ai_call_contents from anon, authenticated;

-- 2. Events ---------------------------------------------------------------

create table public.events (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_id uuid references public.courses (id) on delete cascade,
  material_id uuid references public.materials (id) on delete cascade,
  run_kind text check (char_length(run_kind) between 1 and 50),
  run_id uuid,
  type text not null check (char_length(type) between 1 and 50),
  data jsonb not null default '{}'
    check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 100000),
  created_at timestamptz not null default now()
);

comment on table public.events is 'Everything that happened, in order: what a Student did and what the code decided. Only grows, until its Material or Course is deleted. Can hold solutions, so Students cannot read it.';
comment on column public.events.run_id is 'The piece of work the event belongs to, as in ai_usage.';

create index events_owner_created_at_idx on public.events (owner, created_at);
create index events_course_id_idx on public.events (course_id);
create index events_material_id_idx on public.events (material_id);

alter table public.events enable row level security;

-- Only what a Student does. What the code decides is written by the workflows,
-- so nobody can invent it through the API.
create policy "Students can add their own events"
on public.events for insert to authenticated
with check (
  (select auth.uid()) = owner
  and type in (
    'course_created', 'course_renamed', 'course_deleted',
    'material_uploaded', 'material_renamed', 'material_moved',
    'material_opened', 'material_deleted', 'parse_requested'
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

revoke all on table public.events from anon, authenticated;
grant insert (course_id, material_id, run_kind, run_id, type, data) on table public.events to authenticated;
