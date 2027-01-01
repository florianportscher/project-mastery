-- Row Level Security tests for public.ai_task_settings. Run with `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com');
update public.profiles set developer = true where id = '11111111-1111-1111-1111-111111111111';
insert into public.ai_task_settings (owner, task, effort)
values ('22222222-2222-2222-2222-222222222222', 'ingest', 'low');

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok('select * from public.ai_task_settings', '42501', null, 'anon has no access');

set local role authenticated;
set local request.jwt.claims = '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
select throws_ok(
  $$insert into public.ai_task_settings (task, model_id) values ('other', 'meta/muse-ember-1.1')$$,
  '42501', null, 'a Student without the flag cannot choose a model');
select is_empty('select * from public.ai_task_settings', 'nor read what is stored');

set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select lives_ok(
  $$insert into public.ai_task_settings (task, effort) values ('ingest', 'high')$$,
  'a developer stores a setting');
select lives_ok(
  $$insert into public.ai_task_settings (owner, task, effort)
    values ('11111111-1111-1111-1111-111111111111', 'ingest', 'low')
    on conflict (owner, task) do update set owner = excluded.owner, task = excluded.task, effort = excluded.effort$$,
  'and changes it the way the app does');
select lives_ok(
  $$update public.ai_task_settings set enabled = true where task = 'ingest'$$,
  'a developer switches a task on');
select results_eq('select effort from public.ai_task_settings', $$values ('low')$$,
  'a developer reads only their own');
select throws_ok(
  $$insert into public.ai_task_settings (owner, task, effort) values ('22222222-2222-2222-2222-222222222222', 'other', 'max')$$,
  '42501', null, 'a developer cannot change another account''s');
delete from public.ai_task_settings;
reset role;
select results_eq('select owner from public.ai_task_settings',
  $$values ('22222222-2222-2222-2222-222222222222'::uuid)$$, 'a developer deletes only their own');

select * from finish();
rollback;
