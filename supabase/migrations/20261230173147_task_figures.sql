-- A task can stand with figures of the Materials, which the Student sees under
-- it. Each is {"materialId", "document", "page"}; the pictures on that page are
-- already in material_pages.

alter table public.tasks
  add column figures jsonb not null default '[]' check (jsonb_typeof(figures) = 'array');

comment on column public.tasks.figures is 'The pages whose figures are shown under the task, never one that also holds a printed solution.';

grant select (figures) on table public.tasks to authenticated;
