-- Row Level Security tests for public.course_files, public.preparations,
-- public.sessions and public.tasks. Run with `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;

select plan(54);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com');
insert into public.courses (id, owner, name)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 'Hers'),
  ('bbbbbbbb-0000-4000-8000-000000000001', '22222222-2222-2222-2222-222222222222', 'His');
insert into public.course_files (course_id, owner, name, content)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 'plan.json', '{}'),
  ('bbbbbbbb-0000-4000-8000-000000000001', '22222222-2222-2222-2222-222222222222', 'plan.json', '{}');
insert into public.preparations (course_id, owner)
values ('bbbbbbbb-0000-4000-8000-000000000001', '22222222-2222-2222-2222-222222222222');
insert into public.sessions (course_id, owner, kind, messages)
values ('bbbbbbbb-0000-4000-8000-000000000001', '22222222-2222-2222-2222-222222222222', 'briefing', '[]');
insert into public.tasks (id, course_id, owner, topic, kind, text, solution)
values
  ('aaaaaaaa-1111-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 't1', 'try', 'Hers', 'secret'),
  ('bbbbbbbb-1111-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001', '22222222-2222-2222-2222-222222222222', 't1', 'try', 'His', 'secret');

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok('select * from public.course_files', '42501', null, 'anon cannot read files');
select throws_ok('select * from public.preparations', '42501', null, 'anon cannot read preparations');
select throws_ok('select * from public.sessions', '42501', null, 'anon cannot read sessions');

set local role authenticated;
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

-- Files: read and change their content, nothing else.
select is((select count(*)::int from public.course_files), 1, 'a Student reads only their own files');
update public.course_files set content = '{"confirmed": true}';
select throws_ok(
  $$insert into public.course_files (course_id, name, content) values ('aaaaaaaa-0000-4000-8000-000000000001', 'x.md', '')$$,
  '42501', null, 'a Student cannot add files');
select throws_ok(
  $$update public.course_files set owner = '22222222-2222-2222-2222-222222222222'$$,
  '42501', null, 'a Student cannot give files away');
select throws_ok('delete from public.course_files', '42501', null, 'a Student cannot delete files');

-- Preparations: start their own, once.
select lives_ok(
  $$insert into public.preparations (course_id) values ('aaaaaaaa-0000-4000-8000-000000000001')$$,
  'a Student prepares their own Course');
select throws_ok(
  $$insert into public.preparations (course_id) values ('aaaaaaaa-0000-4000-8000-000000000001')$$,
  '23505', null, 'a Course has one preparation');
select throws_ok(
  $$insert into public.preparations (course_id) values ('bbbbbbbb-0000-4000-8000-000000000001')$$,
  '42501', null, 'a Student cannot prepare another''s Course');
select results_eq(
  $$update public.preparations set status = 'failed' returning course_id$$,
  $$values ('aaaaaaaa-0000-4000-8000-000000000001'::uuid)$$,
  'a Student changes only their own preparation');

-- Sessions: open and write in their own.
select lives_ok(
  $$insert into public.sessions (course_id, kind, messages) values ('aaaaaaaa-0000-4000-8000-000000000001', 'briefing', '[]')$$,
  'a Student opens a briefing in their own Course');
select throws_ok(
  $$insert into public.sessions (course_id, kind, messages) values ('aaaaaaaa-0000-4000-8000-000000000001', 'briefing', '[]')$$,
  '23505', null, 'a Course has one briefing');
select throws_ok(
  $$insert into public.sessions (course_id, kind, messages) values ('bbbbbbbb-0000-4000-8000-000000000001', 'briefing', '[]')$$,
  '42501', null, 'a Student cannot open one in another''s Course');
select results_eq(
  $$update public.sessions set turn = 2 returning course_id$$,
  $$values ('aaaaaaaa-0000-4000-8000-000000000001'::uuid)$$,
  'a Student writes only in their own session');
select lives_ok(
  $$insert into public.sessions (course_id, kind, topic, step) values
    ('aaaaaaaa-0000-4000-8000-000000000001', 'topic', 't1', 'try'),
    ('aaaaaaaa-0000-4000-8000-000000000001', 'topic', 't2', 'chapter')$$,
  'a Student opens a session for each topic');
select throws_ok(
  $$insert into public.sessions (course_id, kind, topic, step) values ('aaaaaaaa-0000-4000-8000-000000000001', 'topic', 't1', 'try')$$,
  '23505', null, 'a topic has one session');
select lives_ok(
  $$insert into public.sessions (course_id, kind, topic, chat) values
    ('aaaaaaaa-0000-4000-8000-000000000001', 'question', 't1', '[{"from": "student", "text": "Why?"}]')$$,
  'a Student asks about a topic they work on');
select throws_ok(
  $$insert into public.sessions (course_id, kind, topic) values ('aaaaaaaa-0000-4000-8000-000000000001', 'question', 't1')$$,
  '23505', null, 'a topic has one conversation');
select throws_ok(
  $$insert into public.sessions (course_id, kind) values ('aaaaaaaa-0000-4000-8000-000000000001', 'question')$$,
  '23514', null, 'a question is about a topic');
select throws_ok(
  $$insert into public.sessions (course_id, kind, topic, step) values ('aaaaaaaa-0000-4000-8000-000000000001', 'question', 't3', 'solved')$$,
  '23514', null, 'and finishes none');
select throws_ok('delete from public.sessions', '42501', null, 'a Student cannot delete sessions');

-- Tasks: read their own without the solution, answer each once.
select results_eq('select text from public.tasks', $$values ('Hers')$$, 'a Student reads only their own tasks');
select throws_ok('select solution from public.tasks', '42501', null, 'a Student cannot read a solution');
select results_eq('select figures from public.tasks', $$values ('[]'::jsonb)$$, 'a Student reads the figures of their task');
select throws_ok(
  $$update public.tasks set answer = 'x', answered_at = now(), verdict = 'correct'$$,
  '42501', null, 'a Student cannot judge their own answer');
select results_eq(
  $$update public.tasks set helped = true returning text$$,
  $$values ('Hers')$$, 'a Student asked for help with only their own task');
select results_eq(
  $$update public.tasks set answer = 'My answer', answered_at = now() returning text$$,
  $$values ('Hers')$$, 'a Student answers only their own task');
select is_empty(
  $$update public.tasks set answer = 'Another', answered_at = now() returning text$$,
  'an answer is final');
select throws_ok(
  $$insert into public.tasks (course_id, owner, topic, kind, text, solution)
    values ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 't1', 'try', 'x', 'x')$$,
  '42501', null, 'a Student cannot add tasks');
select throws_ok(
  $$insert into public.tasks (course_id, topic, kind, text)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 't2', 'practise', 'Easy')$$,
  '42501', null, 'nor one to practise with');
select lives_ok(
  $$insert into public.tasks (course_id, topic, kind, text)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 't2', 'explain', 'What is it?')$$,
  'a Student begins to explain a topic');
select throws_ok(
  $$insert into public.tasks (course_id, topic, kind, text)
    values ('aaaaaaaa-0000-4000-8000-000000000001', 't2', 'explain', 'What is it?')$$,
  '23505', null, 'once at a time');
select throws_ok(
  $$insert into public.tasks (course_id, topic, kind, text)
    values ('bbbbbbbb-0000-4000-8000-000000000001', 't2', 'explain', 'What is it?')$$,
  '42501', null, 'and only in their own Course');
select throws_ok(
  $$update public.tasks set earlier = '[]'$$,
  '42501', null, 'a Student cannot change what they answered before');
select is_empty(
  $$update public.tasks set given_up_at = now() where topic = 't1' returning text$$,
  'an answered task cannot be given up');
select is(
  public.given_up_solution('aaaaaaaa-1111-4000-8000-000000000001'),
  null, 'the solution of a task that is not given up stays closed');
select results_eq(
  $$update public.tasks set given_up_at = now() where topic = 't2' returning text$$,
  $$values ('What is it?')$$, 'an open one can');
select is_empty(
  $$update public.tasks set answer = 'x', answered_at = now() where topic = 't2' returning text$$,
  'and is answered no more');
reset role;
update public.tasks set answer = null, answered_at = null, given_up_at = now() where solution = 'secret';
set local role authenticated;
select is(
  public.given_up_solution('aaaaaaaa-1111-4000-8000-000000000001'),
  'secret', 'a Student reads the solution of a task they gave up');
select is(
  public.given_up_solution('bbbbbbbb-1111-4000-8000-000000000001'),
  null, 'but not of another''s');

-- Late Materials: the Student says what they have seen, the code what is in.
select lives_ok(
  $$update public.sessions set materials_seen_at = now()$$,
  'a Student says that they have seen the new material');
select throws_ok(
  $$update public.preparations set material_ids = '{}'$$,
  '42501', null, 'a Student cannot say what the topics are made from');

-- Events: what a Student causes, not what the code did.
select lives_ok(
  $$insert into public.events (type, course_id) values
    ('topics_change_requested', 'aaaaaaaa-0000-4000-8000-000000000001'),
    ('new_material_seen', 'aaaaaaaa-0000-4000-8000-000000000001')$$,
  'a Student records a wish for the topics and what they have seen');
select lives_ok(
  $$insert into public.events (type, course_id) values ('plan_confirmed', 'aaaaaaaa-0000-4000-8000-000000000001')$$,
  'a Student records that they confirmed');
select throws_ok(
  $$insert into public.events (type, course_id) values ('plan_saved', 'aaaaaaaa-0000-4000-8000-000000000001')$$,
  '42501', null, 'a Student cannot invent what the tutor did');

select throws_ok(
  $$select public.store_course_files('aaaaaaaa-0000-4000-8000-000000000001', '{}', '{}')$$,
  '42501', null, 'a Student cannot write files past the policies');

reset role;
-- Writing what rests on other files.
savepoint files;
delete from public.course_files where course_id = 'aaaaaaaa-0000-4000-8000-000000000001';
set local role service_role;
select is(
  public.store_course_files('aaaaaaaa-0000-4000-8000-000000000001', '{"map.json": "1", "chapters/t1.md": "a"}', '{"map.json": null}'),
  true, 'files are written when what they rest on is as it was read');
select is(
  public.store_course_files('aaaaaaaa-0000-4000-8000-000000000001', '{"chapters/t1.md": "b"}', '{"map.json": "0"}'),
  false, 'and not when it has changed');
select is(
  public.store_course_files('aaaaaaaa-0000-4000-8000-000000000001', '{"map.json": "2"}', '{"map.json": "1"}', 'chapters/'),
  false, 'nor when the folder has a file that was not read');
select is(
  public.store_course_files('aaaaaaaa-0000-4000-8000-000000000001', '{"map.json": "2"}', '{"map.json": "1", "chapters/t1.md": "a"}', 'chapters/'),
  true, 'a folder that was read as a whole is no obstacle');
reset role;
select results_eq(
  $$select name, content from public.course_files where course_id = 'aaaaaaaa-0000-4000-8000-000000000001' order by name collate "C"$$,
  $$values ('chapters/t1.md', 'a'), ('map.json', '2')$$, 'a refused write changes nothing');
rollback to savepoint files;

select results_eq(
  $$select owner, content from public.course_files
    where owner in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222') order by owner$$,
  $$values ('11111111-1111-1111-1111-111111111111'::uuid, '{"confirmed": true}'),
    ('22222222-2222-2222-2222-222222222222'::uuid, '{}')$$,
  'a Student changed only their own file');
delete from public.courses where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select is(
  (select count(*)::int from (
    select owner from public.course_files
    union all select owner from public.preparations
    union all select owner from public.sessions
    union all select owner from public.tasks
  ) as rows where owner in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222')),
  4, 'all of it goes with the Course, another''s stays');

select * from finish();
rollback;
