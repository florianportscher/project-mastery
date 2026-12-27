-- The whole schema in one file: it replaces the 112 migrations of the first
-- version (git tag before-rebuild-2026-12-27). It first clears what an older
-- database still holds, with its data, so it runs on a fresh database and on
-- an existing one alike. Accounts (auth.users) stay, and so do the files in
-- Storage, which SQL cannot delete: empty the bucket by hand.

-- 1. Clear the old schema -------------------------------------------------

do $$
declare
  r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('drop table public.%I cascade', r.tablename);
  end loop;
  -- Functions of an extension go with the extension.
  for r in
    select p.oid::regprocedure as signature
    from pg_proc as p
    where p.pronamespace = 'public'::regnamespace
      and not exists (
        select 1 from pg_depend as d where d.objid = p.oid and d.deptype = 'e'
      )
  loop
    execute format('drop function %s cascade', r.signature);
  end loop;
end;
$$;

drop schema if exists private cascade;
drop collation if exists public.natural;
drop extension if exists vector;

-- The platform lets anon and authenticated use every new table and function.
-- Take that away, so a new one is closed until a migration grants it.
alter default privileges in schema public
  revoke all on tables from anon, authenticated;
alter default privileges in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges in schema public
  revoke execute on functions from anon, authenticated;
-- PUBLIC's right to execute is a global default, not one of the schema.
alter default privileges revoke execute on functions from public;

-- 2. Accounts -------------------------------------------------------------

-- Internal helpers live in a schema that the Data API does not expose, so
-- they cannot be called over HTTP.
create schema private;
revoke all on schema private from public;

-- Keeps `updated_at` current on every update.
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function private.set_updated_at() from public, anon, authenticated;

-- One profile per auth user. Product data references `profiles.id`.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'Public profile data for each auth user, created on signup.';

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function private.set_updated_at();

-- A user sees and edits only their own profile. Rows are created by the
-- signup trigger and removed with the auth user, so there are no insert or
-- delete policies.
alter table public.profiles enable row level security;

create policy "Users can read their own profile"
on public.profiles for select to authenticated
using ((select auth.uid()) = id);

create policy "Users can update their own profile"
on public.profiles for update to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

-- Every table: take away the platform's default privileges, then grant only
-- what the policies allow.
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (display_name) on table public.profiles to authenticated;

-- Creates the profile when Supabase Auth creates a user. Runs as the owner
-- (security definer) because the auth service role cannot write to `public`.
-- The display name comes from user-controlled signup metadata, so it is
-- trimmed and cut to the column limit instead of failing the signup.
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), 100)
  );
  return new;
end;
$$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_new_user();

-- The accounts that existed before.
insert into public.profiles (id, display_name)
select id, left(nullif(trim(raw_user_meta_data ->> 'display_name'), ''), 100)
from auth.users;

-- 3. Courses and Materials ------------------------------------------------

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.courses is 'A Course a Student studies for. Holds its Materials.';

create index courses_owner_updated_at_idx on public.courses (owner, updated_at desc);

create trigger courses_set_updated_at
before update on public.courses
for each row execute function private.set_updated_at();

alter table public.courses enable row level security;

create policy "Students can read their own courses"
on public.courses for select to authenticated
using ((select auth.uid()) = owner);

create policy "Students can create their own courses"
on public.courses for insert to authenticated
with check ((select auth.uid()) = owner);

create policy "Students can update their own courses"
on public.courses for update to authenticated
using ((select auth.uid()) = owner)
with check ((select auth.uid()) = owner);

create policy "Students can delete their own courses"
on public.courses for delete to authenticated
using ((select auth.uid()) = owner);

revoke all on table public.courses from anon, authenticated;
grant select, insert, delete on table public.courses to authenticated;
grant update (name) on table public.courses to authenticated;

-- Orders names by the numbers in them: "Lecture 2" before "Lecture 10".
create collation public.natural (provider = icu, locale = 'und-u-kn');

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 200),
  media_type text not null
    check (media_type in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  size_bytes bigint not null check (size_bytes between 1 and 20971520),
  storage_path text not null,
  position integer not null default -1 check (position >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  parse_status text not null default 'queued'
    check (parse_status in ('not_parsed', 'queued', 'parsing', 'parsed', 'failed')),
  parse_failure text check (char_length(parse_failure) between 1 and 300),
  parse_start_failed boolean not null default false,
  pages_total integer check (pages_total >= 1),
  pages_done integer not null default 0,
  heartbeat_at timestamptz not null default now(),
  language text check (char_length(language) between 2 and 35),
  notes text check (char_length(notes) <= 1000),
  check (storage_path = owner::text || '/' || course_id::text || '/' || id::text),
  check (pages_done >= 0 and (pages_total is null or pages_done <= pages_total)),
  unique (course_id, position) deferrable initially deferred
);

comment on table public.materials is 'A file a Student uploaded to one Course. The bytes are in the course-files bucket at storage_path.';
comment on column public.materials.position is 'The Material''s place in Course order, 0-based. Set on upload by the numbers in its name, moved by the Student.';
comment on column public.materials.parse_status is 'Written by queue_material_parse and the parse workflow only.';
comment on column public.materials.parse_start_failed is 'True while a queued Material''s workflow could not start. Written by record_parse_start_failure and queue_material_parse only.';
comment on column public.materials.heartbeat_at is 'When a parse step or queue_material_parse last touched the Material. A queued or parsing Material untouched for 30 minutes counts as failed.';
comment on column public.materials.language is 'The Material''s language as an English name, such as German, from its parse; null until then.';
comment on column public.materials.notes is 'Non-standard notation and conventions of the Material, from its parse; empty when it has none, null until then.';

create index materials_course_id_created_at_idx on public.materials (course_id, created_at desc);
create index materials_owner_idx on public.materials (owner);

create trigger materials_set_updated_at
before update on public.materials
for each row execute function private.set_updated_at();

-- Gives a new Material its place in Course order.
create function public.place_material()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_position integer;
begin
  if new.position >= 0 then
    return new;
  end if;
  -- One upload at a time per Course.
  perform pg_advisory_xact_lock(hashtextextended(new.course_id::text, 0));

  if new.name ~ '\d' then
    select min(m.position) into v_position
    from public.materials as m
    where m.course_id = new.course_id
      and m.name ~ '\d'
      and (m.name collate public.natural) > (new.name collate public.natural);
    if v_position is null then
      select coalesce(max(m.position) + 1, 0) into v_position
      from public.materials as m
      where m.course_id = new.course_id and m.name ~ '\d';
    end if;
  else
    select coalesce(max(m.position) + 1, 0) into v_position
    from public.materials as m
    where m.course_id = new.course_id;
  end if;

  update public.materials
  set position = position + 1
  where course_id = new.course_id and position >= v_position;
  new.position := v_position;
  return new;
end;
$$;

revoke execute on function public.place_material() from public, anon, authenticated;

create trigger materials_place
before insert on public.materials
for each row execute function public.place_material();

alter table public.materials enable row level security;

create policy "Students can read their own materials"
on public.materials for select to authenticated
using ((select auth.uid()) = owner);

create policy "Students can add materials to their own courses"
on public.materials for insert to authenticated
with check (
  (select auth.uid()) = owner
  and exists (
    select 1 from public.courses
    where courses.id = materials.course_id
      and courses.owner = (select auth.uid())
  )
);

create policy "Students can update their own materials"
on public.materials for update to authenticated
using ((select auth.uid()) = owner)
with check ((select auth.uid()) = owner);

create policy "Students can delete their own materials"
on public.materials for delete to authenticated
using ((select auth.uid()) = owner);

revoke all on table public.materials from anon, authenticated;
grant select, delete on table public.materials to authenticated;
grant insert (id, owner, course_id, name, media_type, size_bytes, storage_path)
  on table public.materials to authenticated;
grant update (name) on table public.materials to authenticated;

create function public.move_material(p_material_id uuid, p_direction text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_course_id uuid;
  v_position integer;
  v_other uuid;
  v_other_position integer;
begin
  if p_direction not in ('up', 'down') then
    raise exception 'direction must be up or down';
  end if;
  select course_id into v_course_id
  from public.materials
  where id = p_material_id and owner = (select auth.uid());
  if not found then
    return false;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_course_id::text, 0));
  select position into v_position from public.materials where id = p_material_id;

  select id, position into v_other, v_other_position
  from public.materials
  where course_id = v_course_id
    and case when p_direction = 'up' then position < v_position else position > v_position end
  order by case when p_direction = 'up' then -position else position end
  limit 1;
  if not found then
    return false;
  end if;

  update public.materials
  set position = case when id = p_material_id then v_other_position else v_position end
  where id in (p_material_id, v_other);
  return true;
end;
$$;

comment on function public.move_material(uuid, text) is 'Moves the caller''s Material one place up or down in Course order; true when it moved.';
revoke execute on function public.move_material(uuid, text) from public, anon;
grant execute on function public.move_material(uuid, text) to authenticated;

-- 4. Reading a Material ---------------------------------------------------

create table public.material_pages (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  material_id uuid not null references public.materials (id) on delete cascade,
  page_number integer not null check (page_number >= 1),
  units jsonb not null check (jsonb_typeof(units) = 'array'),
  pictures jsonb,
  language text,
  notes text,
  skipped text
    check (skipped in ('blank', 'overlay', 'unreadable', 'uncovered', 'titles')),
  created_at timestamptz not null default now(),
  constraint material_pages_skipped_has_no_units check (skipped is null or units = '[]'::jsonb),
  unique (material_id, page_number)
);

comment on table public.material_pages is 'The stored result of reading one page, so a parse that stops goes on where it was.';
comment on column public.material_pages.units is 'The units that start on this page, in reading order: markdown, label (heading, content, exercise, solution, admin), pageFrom, pageTo.';
comment on column public.material_pages.pictures is 'The pictures on the page: [{ description, box: { left, top, right, bottom } }], the box in whole numbers from 0 to 1000 of the page''s width and height.';
comment on column public.material_pages.skipped is 'Why the page has no units: blank, overlay (a slide build-up the next page repeats), unreadable (its call failed), uncovered (read, but nothing came back) or titles.';

create index material_pages_owner_idx on public.material_pages (owner);

alter table public.material_pages enable row level security;

create policy "Students can read their own material pages"
on public.material_pages for select to authenticated
using ((select auth.uid()) = owner);

revoke all on table public.material_pages from anon, authenticated;
grant select on table public.material_pages to authenticated;

create table public.chunks (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  material_id uuid not null references public.materials (id) on delete cascade,
  position integer not null check (position >= 0),
  page_from integer not null check (page_from >= 1),
  page_to integer not null,
  label text not null check (label in ('content', 'exercise', 'solution', 'admin')),
  markdown text not null,
  heading text,
  created_at timestamptz not null default now(),
  check (page_to >= page_from),
  unique (material_id, position)
);

comment on table public.chunks is 'A labeled markdown unit of a parsed Material, with the pages it came from.';
comment on column public.chunks.heading is 'The last heading at or before it in its Material; null before the first.';

create index chunks_course_id_idx on public.chunks (course_id);
create index chunks_owner_idx on public.chunks (owner);

alter table public.chunks enable row level security;

create policy "Students can read their own chunks"
on public.chunks for select to authenticated
using ((select auth.uid()) = owner);

revoke all on table public.chunks from anon, authenticated;
grant select on table public.chunks to authenticated;

create function public.queue_material_parse(material_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with queued as (
    update public.materials
    set
      parse_status = 'queued',
      parse_failure = null,
      parse_start_failed = false,
      heartbeat_at = now()
    where id = queue_material_parse.material_id
      and owner = (select auth.uid())
      and (
        parse_status in ('not_parsed', 'failed')
        or (parse_status = 'queued' and parse_start_failed)
        or (
          parse_status in ('queued', 'parsing')
          and heartbeat_at < now() - interval '30 minutes'
        )
      )
    returning id
  )
  select exists (select 1 from queued);
$$;

comment on function public.queue_material_parse(uuid) is 'Queues a parse of the caller''s Material unless one is waiting or running; true when it did.';
revoke execute on function public.queue_material_parse(uuid) from public, anon;
grant execute on function public.queue_material_parse(uuid) to authenticated;

create function public.record_parse_start_failure(material_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with marked as (
    update public.materials
    set parse_start_failed = true
    where id = record_parse_start_failure.material_id
      and owner = (select auth.uid())
      and parse_status = 'queued'
    returning id
  )
  select exists (select 1 from marked);
$$;

comment on function public.record_parse_start_failure(uuid) is 'Marks the caller''s queued Material as not started; true when it did.';
revoke execute on function public.record_parse_start_failure(uuid) from public, anon;
grant execute on function public.record_parse_start_failure(uuid) to authenticated;

create function public.replace_material_chunks(p_material_id uuid, p_chunks jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_owner uuid;
  v_course_id uuid;
begin
  select owner, course_id into v_owner, v_course_id
  from public.materials
  where id = p_material_id
  for update;
  if not found then
    return;
  end if;

  delete from public.chunks where material_id = p_material_id;

  insert into public.chunks (
    owner, course_id, material_id, position, page_from, page_to, label,
    markdown, heading
  )
  select
    v_owner, v_course_id, p_material_id, c.position, c.page_from, c.page_to,
    c.label, c.markdown, c.heading
  from jsonb_to_recordset(p_chunks) as c (
    position integer, page_from integer, page_to integer, label text,
    markdown text, heading text
  );
end;
$$;

comment on function public.replace_material_chunks(uuid, jsonb) is 'Replaces a Material''s chunks in one transaction. Parse workflow (service role) only.';
revoke execute on function public.replace_material_chunks(uuid, jsonb) from public, anon, authenticated;

-- 5. AI cost --------------------------------------------------------------

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  task text not null check (char_length(task) between 1 and 50),
  model_id text not null check (char_length(model_id) between 1 and 200),
  input_tokens integer not null check (input_tokens >= 0),
  cached_input_tokens integer not null default 0,
  output_tokens integer not null check (output_tokens >= 0),
  cost_usd numeric not null check (cost_usd >= 0),
  estimated boolean not null default false,
  created_at timestamptz not null default now(),
  check (cached_input_tokens >= 0 and cached_input_tokens <= input_tokens)
);

comment on table public.ai_usage is 'One record per AI call made for a Student, with its tokens and cost in USD. Counts against the Daily limit.';

create index ai_usage_owner_created_at_idx on public.ai_usage (owner, created_at);

-- Only the server writes records, so a Student can neither add nor change one.
alter table public.ai_usage enable row level security;

create policy "Students can read their own AI usage"
on public.ai_usage for select to authenticated
using ((select auth.uid()) = owner);

revoke all on table public.ai_usage from anon, authenticated;
grant select on table public.ai_usage to authenticated;

-- 6. Files ----------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'course-files', 'course-files', false, 52428800,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

-- Files live at <owner>/<course>/<material>, so the first folder decides. An
-- older database has these policies already.
do $$
declare
  own constant text := $q$bucket_id = 'course-files' and (storage.foldername(name))[1] = (select auth.uid()::text)$q$;
begin
  if exists (
    select 1 from pg_policies
    where schemaname = 'storage' and policyname = 'Users can read their own course files'
  ) then
    return;
  end if;
  execute format('create policy "Users can read their own course files" on storage.objects for select to authenticated using (%s)', own);
  execute format('create policy "Users can upload their own course files" on storage.objects for insert to authenticated with check (%s)', own);
  execute format('create policy "Users can update their own course files" on storage.objects for update to authenticated using (%s) with check (%s)', own, own);
  execute format('create policy "Users can delete their own course files" on storage.objects for delete to authenticated using (%s)', own);
end;
$$;

-- 7. Later tables ---------------------------------------------------------

-- The service role (workflows) works with every table, also with later ones.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to service_role;
