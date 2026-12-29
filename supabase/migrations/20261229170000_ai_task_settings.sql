-- What a developer changed for the AI calls of their own account: another
-- model, effort or prompt per task. The next call of the task uses it.

create table public.ai_task_settings (
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  task text not null check (char_length(task) between 1 and 50),
  model_id text check (char_length(model_id) between 1 and 200),
  effort text check (char_length(effort) between 1 and 20),
  instructions text check (char_length(instructions) between 1 and 50000),
  updated_at timestamptz not null default now(),
  primary key (owner, task)
);

comment on table public.ai_task_settings is 'A developer''s own model, effort and prompt for an AI task, for the calls of their account. Null means the app''s default. Ignored when the account has lost the developer flag.';

create trigger ai_task_settings_set_updated_at
before update on public.ai_task_settings
for each row execute function private.set_updated_at();

alter table public.ai_task_settings enable row level security;

create policy "Developers manage their own task settings"
on public.ai_task_settings for all to authenticated
using (
  (select auth.uid()) = owner
  and (select developer from public.profiles where id = (select auth.uid()))
)
with check (
  (select auth.uid()) = owner
  and (select developer from public.profiles where id = (select auth.uid()))
);

revoke all on table public.ai_task_settings from anon, authenticated;
grant select, delete on table public.ai_task_settings to authenticated;
grant insert (owner, task, model_id, effort, instructions),
  update (owner, task, model_id, effort, instructions)
  on table public.ai_task_settings to authenticated;
