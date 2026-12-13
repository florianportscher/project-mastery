-- Sessions, chapters, tasks and answers (#626): a Student reads and writes
-- only their own, a KC is in at most one chapter of its Course, a Course has
-- one open session, and all of it goes with the Course. Run with
-- `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com');

insert into public.courses (id, owner, name)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Statistics'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 'Biology');

insert into public.kcs (id, owner, course_id, name, description, origin, position)
values
  ('cccccccc-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
    'aaaaaaaa-0000-0000-0000-000000000001', 'p-value', '.', 'content', 1),
  ('cccccccc-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222',
    'aaaaaaaa-0000-0000-0000-000000000002', 'Cells', '.', 'content', 1);

insert into public.tasks (id, owner, course_id, kind, statement, choices, correct_choice)
values
  ('dddddddd-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
    'aaaaaaaa-0000-0000-0000-000000000001', 'quick', 'What is p?', '["a", "b", "c"]', 1),
  ('dddddddd-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222',
    'aaaaaaaa-0000-0000-0000-000000000002', 'quick', 'What is a cell?', '["a", "b", "c"]', 0);

set local role authenticated;
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

select lives_ok(
  $$insert into public.chapters (id, course_id)
    values ('eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001');
    insert into public.chapter_kcs (chapter_id, course_id, kc_id, position)
    values ('eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
      'cccccccc-0000-0000-0000-000000000001', 0)$$,
  'a Student adds a chapter with a KC to their own Course');
select throws_ok(
  $$insert into public.chapters (course_id) values ('aaaaaaaa-0000-0000-0000-000000000002')$$,
  '42501', null, 'a Student cannot add a chapter to another Student''s Course');
select lives_ok(
  $$insert into public.chapters (id, course_id)
    values ('eeeeeeee-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001')$$,
  'a second chapter in the same Course');
select throws_ok(
  $$insert into public.chapter_kcs (chapter_id, course_id, kc_id, position)
    values ('eeeeeeee-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001',
      'cccccccc-0000-0000-0000-000000000001', 0)$$,
  '23505', null, 'a KC is in at most one chapter of its Course');
select throws_ok(
  $$insert into public.chapter_kcs (chapter_id, course_id, kc_id, position)
    values ('eeeeeeee-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001',
      'cccccccc-0000-0000-0000-000000000002', 0)$$,
  '42501', null, 'a Student cannot link another Student''s KC');
select lives_ok(
  $$insert into public.sessions (course_id, chapter_id, started_on)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', '2026-12-14')$$,
  'a Student starts a session on their chapter');
select throws_ok(
  $$insert into public.sessions (course_id, started_on)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '2026-12-14')$$,
  '23505', null, 'a Course has one open session');
select lives_ok(
  $$insert into public.answers (course_id, task_id, choice)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', 1)$$,
  'a Student answers their own quick question');
select throws_ok(
  $$insert into public.answers (course_id, task_id, choice)
    values ('aaaaaaaa-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000002', 0)$$,
  '42501', null, 'a Student cannot answer another Student''s task');
select lives_ok(
  $$insert into public.tasks (owner, course_id, session_id, kind, statement, choices, correct_choice)
    select owner, course_id, id, 'quick', 'Which?', '["a", "b"]', 0 from public.sessions;
    insert into public.task_kcs (task_id, kc_id, owner, course_id)
    select t.id, 'cccccccc-0000-0000-0000-000000000001', t.owner, t.course_id
    from public.tasks t where t.statement = 'Which?'$$,
  'a Student adds a quick question to their own session, with their own KC');
select throws_ok(
  $$insert into public.tasks (owner, course_id, kind, statement, choices, correct_choice)
    values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001', 'quick', 'x', '["a"]', 0)$$,
  '42501', null, 'a quick question needs the Student''s own session');
select throws_ok(
  $$insert into public.tasks (owner, course_id, session_id, kind, statement, choices, correct_choice)
    select '22222222-2222-2222-2222-222222222222', course_id, id, 'quick', 'x', '["a"]', 0 from public.sessions$$,
  '42501', null, 'a Student cannot add a task owned by another Student');
select throws_ok(
  $$insert into public.task_kcs (task_id, kc_id, owner, course_id)
    select t.id, 'cccccccc-0000-0000-0000-000000000002', t.owner, t.course_id
    from public.tasks t where t.statement = 'Which?'$$,
  '42501', null, 'a quick question cannot ask about another Student''s KC');
select throws_ok(
  $$update public.chapters set owner = '22222222-2222-2222-2222-222222222222'$$,
  '42501', null, 'a Student cannot change who owns a chapter');

set local request.jwt.claims = '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';

select is_empty(
  $$select id from public.chapters union all select chapter_id from public.chapter_kcs
    union all select id from public.sessions union all select task_id from public.answers
    union all select id from public.tasks where course_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$,
  'another Student reads none of it');

reset role;

delete from public.courses where id = 'aaaaaaaa-0000-0000-0000-000000000001';

-- Filtered as a whole: the local database may hold other checkouts' rows.
select is_empty(
  $$select * from (
      select course_id from public.chapters union all select course_id from public.chapter_kcs
      union all select course_id from public.sessions union all select course_id from public.answers
      union all select course_id from public.tasks
    ) rows where course_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$,
  'it goes with its Course');

select * from finish();
rollback;
