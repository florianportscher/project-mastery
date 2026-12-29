-- The developer view: an account with the flag may read what the app recorded
-- about itself, its AI calls' contents and its events, and nobody else's.

alter table public.profiles
  add column developer boolean not null default false;

comment on column public.profiles.developer is 'Opens the developer view of the account''s own data. Set by hand in the database: users may change only their display name.';

-- `profiles` shows a user only their own row, so the subquery is about them.
create policy "Developers can read their own events"
on public.events for select to authenticated
using (
  (select auth.uid()) = owner
  and (select developer from public.profiles where id = (select auth.uid()))
);

create policy "Developers can read their own call contents"
on public.ai_call_contents for select to authenticated
using (
  (select auth.uid()) = owner
  and (select developer from public.profiles where id = (select auth.uid()))
);

grant select on table public.events to authenticated;
grant select on table public.ai_call_contents to authenticated;

create index events_run_id_idx on public.events (run_id);
create index ai_usage_run_id_idx on public.ai_usage (run_id);

comment on table public.events is 'Everything that happened, in order: what a Student did and what the code decided. Only grows, until its Material or Course is deleted. Can hold solutions, so only a developer can read their own.';
comment on table public.ai_call_contents is 'What an AI call was sent and what it answered, without the bytes of files. Goes with its Material or Course; the call''s cost stays in ai_usage. Holds solutions, so only a developer can read their own.';
