-- Materials that come, change or go after a Course was prepared.

-- 1. New versions of a file ----------------------------------------------

alter table public.materials
  add column replaces_id uuid,
  add constraint materials_id_course_id_key unique (id, course_id),
  add constraint materials_replaces_another check (replaces_id <> id),
  -- Of the same Course, so of the same Student too.
  add constraint materials_replaces_id_fkey foreign key (replaces_id, course_id)
    references public.materials (id, course_id) on delete set null (replaces_id);

comment on column public.materials.replaces_id is 'The Material of which this one is a new version. The old one is used until this one is read, and deleted once the topics have moved over to this one.';

create index materials_replaces_id_idx on public.materials (replaces_id, course_id);

grant insert (replaces_id) on table public.materials to authenticated;

-- 2. What the topics are made from ---------------------------------------

alter table public.preparations add column material_ids uuid[];

comment on column public.preparations.material_ids is 'The Materials that the topics were last made from. When others are there, the topics are updated. Null before the first preparation. Written by the preparation only.';

update public.preparations as p
set material_ids = array(
  select (d ->> 'materialId')::uuid
  from jsonb_array_elements(f.content::jsonb -> 'documents') as d
)
from public.course_files as f
where f.course_id = p.course_id
  and f.name = 'map.json'
  and p.status = 'ready';

-- 3. New material in a topic the Student has begun -----------------------

alter table public.sessions
  add column materials_seen_at timestamptz not null default now();

comment on column public.sessions.materials_seen_at is 'When the Student last said that they saw the new material of a topic. What a later file brought to the topic since then is shown as new.';

grant update (materials_seen_at) on table public.sessions to authenticated;

-- 4. Events a Student causes ---------------------------------------------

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
    'passage_marked', 'chapter_read', 'topic_retried',
    'topics_change_requested', 'new_material_seen'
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
