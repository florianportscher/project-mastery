-- The graph (#629): one concept graph per Course, which the Student builds
-- from the KCs of their chapters. It is always read and written as a whole,
-- so boxes, groups, arrows and the last comparison are jsonb, checked by one
-- Zod schema in the app (`graphSchema`). `version` counts the saves, so a
-- save from an older version is refused. It goes with its Course.

create table public.graphs (
  course_id uuid primary key references public.courses (id) on delete cascade,
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  -- One per KC: [{ kcId, x, y, groupId }]; a box in a group lies relative to it.
  boxes jsonb not null default '[]' check (
    jsonb_typeof(boxes) = 'array' and octet_length(boxes::text) <= 200000
  ),
  -- [{ id, name, x, y, width, height, compared }]
  groups jsonb not null default '[]' check (
    jsonb_typeof(groups) = 'array' and octet_length(groups::text) <= 100000
  ),
  -- [{ id, from, to, text, compared }], from and to name KCs.
  arrows jsonb not null default '[]' check (
    jsonb_typeof(arrows) = 'array' and octet_length(arrows::text) <= 300000
  ),
  -- The last comparison: { at, wrong: [{ arrowId, reason }], missing:
  -- [{ from, to, text }] }; null before the first.
  comparison jsonb check (octet_length(comparison::text) <= 50000),
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

comment on table public.graphs is 'A Student''s concept graph of a Course: boxes for KCs, named groups, arrows with what they mean, and the last comparison with the Materials. The AI never edits it.';

create index graphs_owner_idx on public.graphs (owner);

alter table public.graphs enable row level security;

create policy "Students can read their own graphs"
on public.graphs for select to authenticated
using ((select auth.uid()) = owner);

create policy "Students can add graphs to their own Courses"
on public.graphs for insert to authenticated
with check (
  (select auth.uid()) = owner
  and exists (
    select 1 from public.courses c
    where c.id = course_id and c.owner = (select auth.uid())
  )
);

create policy "Students can change their own graphs"
on public.graphs for update to authenticated
using ((select auth.uid()) = owner)
with check ((select auth.uid()) = owner);

revoke all on table public.graphs from anon, authenticated;
grant select on table public.graphs to authenticated;
grant insert (course_id, boxes, groups, arrows, comparison, version)
  on table public.graphs to authenticated;
grant update (boxes, groups, arrows, comparison, version, updated_at)
  on table public.graphs to authenticated;
