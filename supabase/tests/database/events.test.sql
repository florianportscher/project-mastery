-- Row Level Security tests for public.events and public.ai_call_contents,
-- the record of what the app does. Run with `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;

select plan(22);

-- Two Students. The signup trigger creates their profiles.
insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com');
insert into public.courses (id, owner, name)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 'Hers'),
  ('bbbbbbbb-0000-4000-8000-000000000001', '22222222-2222-2222-2222-222222222222', 'His');
insert into public.materials (id, owner, course_id, name, media_type, size_bytes, storage_path, position)
values ('dddddddd-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111',
  'aaaaaaaa-0000-4000-8000-000000000001', 'Lecture', 'application/pdf', 1,
  '11111111-1111-1111-1111-111111111111/aaaaaaaa-0000-4000-8000-000000000001/dddddddd-0000-4000-8000-000000000001', 0);
insert into public.ai_usage (id, owner, course_id, task, model_id, input_tokens, output_tokens, cost_usd)
values ('cccccccc-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111',
  'aaaaaaaa-0000-4000-8000-000000000001', 'ingest', 'meta/muse-ember', 100, 50, 0.25),
  ('cccccccc-0000-4000-8000-000000000002', '11111111-1111-1111-1111-111111111111',
  'aaaaaaaa-0000-4000-8000-000000000001', 'ingest', 'meta/muse-ember', 100, 50, 0.25);
insert into public.ai_call_contents (call_id, owner, course_id, material_id, request)
values
  ('cccccccc-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111',
  'aaaaaaaa-0000-4000-8000-000000000001', null, '{}'),
  ('cccccccc-0000-4000-8000-000000000002', '11111111-1111-1111-1111-111111111111',
  'aaaaaaaa-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001', '{}');

select policies_are('public', 'events',
  array['Students can add their own events', 'Developers can read their own events'],
  'events has exactly the expected policies');
select policies_are('public', 'ai_call_contents',
  array['Developers can read their own call contents'],
  'ai_call_contents has exactly the expected policies');

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok($$insert into public.events (type) values ('course_created')$$, '42501', null, 'anon cannot add events');
select throws_ok('select * from public.ai_call_contents', '42501', null, 'anon cannot read call contents');

set local role authenticated;
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

select lives_ok(
  $$insert into public.events (type, course_id) values ('material_opened', 'aaaaaaaa-0000-4000-8000-000000000001')$$,
  'a Student adds an event to their own Course');
select lives_ok(
  $$insert into public.events (type, course_id, material_id) values
    ('material_opened', 'aaaaaaaa-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000001')$$,
  'a Student adds an event about their own Material');
select throws_ok(
  $$insert into public.events (type, course_id) values ('parse_finished', 'aaaaaaaa-0000-4000-8000-000000000001')$$,
  '42501', null, 'a Student cannot invent what the code did');
select throws_ok(
  $$insert into public.events (type, data) values ('course_created', jsonb_build_object('x', repeat('a', 100001)))$$,
  '23514', null, 'an event cannot be huge');
select throws_ok(
  $$insert into public.events (type, course_id) values ('material_opened', 'bbbbbbbb-0000-4000-8000-000000000001')$$,
  '42501', null, 'a Student cannot add one to another''s Course');
select throws_ok(
  $$insert into public.events (type, owner) values ('course_created', '22222222-2222-2222-2222-222222222222')$$,
  '42501', null, 'a Student cannot add one for another');
select is_empty('select * from public.events', 'a Student cannot read events');
select throws_ok('delete from public.events', '42501', null, 'a Student cannot delete events');
select is_empty('select * from public.ai_call_contents', 'a Student cannot read call contents');

-- With the flag, their own and nobody else's.
reset role;
update public.profiles set developer = true;
insert into public.events (owner, type) values ('22222222-2222-2222-2222-222222222222', 'course_created');
set local role authenticated;
select results_eq('select distinct owner from public.events',
  $$values ('11111111-1111-1111-1111-111111111111'::uuid)$$, 'a developer reads only their own events');
select is((select count(*)::int from public.ai_call_contents), 2, 'a developer reads their own call contents');
select throws_ok('delete from public.ai_call_contents', '42501', null, 'a developer cannot delete call contents');
set local request.jwt.claims = '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
select is((select count(*)::int from public.events), 1, 'another developer reads only theirs');
select is_empty('select * from public.ai_call_contents', 'another developer reads no call contents of hers');
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

-- What goes with a Material or a Course, and what stays.
delete from public.materials where id = 'dddddddd-0000-4000-8000-000000000001';
reset role;
select results_eq(
  $$select (select count(*)::int from public.ai_call_contents where owner = '11111111-1111-1111-1111-111111111111'),
    (select count(*)::int from public.events where owner = '11111111-1111-1111-1111-111111111111')$$,
  $$values (1, 1)$$, 'call contents and events go with their Material, the Course''s other ones stay');
set local role authenticated;
delete from public.courses where id = 'aaaaaaaa-0000-4000-8000-000000000001';
reset role;
select is((select count(*)::int from public.events where owner = '11111111-1111-1111-1111-111111111111'), 0,
  'events go with their Course');
select is((select count(*)::int from public.ai_call_contents where owner = '11111111-1111-1111-1111-111111111111'), 0, 'call contents go with their Course');
select results_eq(
  $$select cost_usd, course_id from public.ai_usage where id = 'cccccccc-0000-4000-8000-000000000001'$$,
  $$values (0.25::numeric, null::uuid)$$, 'the cost of a call stays');

select * from finish();
rollback;
