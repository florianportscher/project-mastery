-- Results (#627): a Student adds verdicts only to their own answers, can only
-- dispute them, stores the feedback only on their own answers, reads no other Student's answers or results, and all of it
-- goes with the Course. Run with `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;

select plan(10);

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

insert into public.tasks (id, owner, course_id, kind, statement, steps)
values
  ('dddddddd-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
    'aaaaaaaa-0000-0000-0000-000000000001', 'new', 'Compute p.', '[]'),
  ('dddddddd-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222',
    'aaaaaaaa-0000-0000-0000-000000000002', 'new', 'Name a cell.', '[]');

insert into public.answers (id, owner, course_id, task_id, text, photos)
values
  ('ffffffff-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
    'aaaaaaaa-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', 'p = 0.03', null),
  ('ffffffff-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222',
    'aaaaaaaa-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000002', null,
    '["aaaaaaaa-0000-0000-0000-000000000002/answers/1.jpg"]');

set local role authenticated;
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

select lives_ok(
  $$insert into public.results (course_id, answer_id, kc_id, verdict, day, mistake)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-000000000001',
      'cccccccc-0000-0000-0000-000000000001', 'wrong', '2026-12-16', 'Swapped the tails.')$$,
  'a Student adds a verdict to their own answer');
select throws_ok(
  $$insert into public.results (course_id, answer_id, kc_id, verdict, day)
    values ('aaaaaaaa-0000-0000-0000-000000000002', 'ffffffff-0000-0000-0000-000000000002',
      'cccccccc-0000-0000-0000-000000000002', 'right', '2026-12-16')$$,
  '42501', null, 'a Student cannot add a verdict to another Student''s answer');
select lives_ok(
  $$update public.results set disputed = true$$,
  'a Student disputes their own verdict');
select throws_ok(
  $$update public.results set verdict = 'right'$$,
  '42501', null, 'a Student cannot change a verdict');
select results_eq(
  $$select verdict, disputed from public.results$$,
  $$values ('wrong', true)$$,
  'the verdict stays, with its flag');
select lives_ok(
  $$update public.answers set read = 'p = 0.03', judgement = '[]', help = '[]'$$,
  'a Student stores the feedback on their own answer');
select throws_ok(
  $$update public.answers set task_id = 'dddddddd-0000-0000-0000-000000000002'$$,
  '42501', null, 'a Student cannot move an answer to another task');
update public.answers set read = 'changed'
  where id = 'ffffffff-0000-0000-0000-000000000002';

set local request.jwt.claims = '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';

select is(
  (select read from public.answers where id = 'ffffffff-0000-0000-0000-000000000002'),
  null, 'a Student cannot change another Student''s answer');

select is_empty(
  $$select id from public.results union all select id from public.answers
    where course_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$,
  'another Student reads neither the answers nor their photos or verdicts');

reset role;

delete from public.courses where id = 'aaaaaaaa-0000-0000-0000-000000000001';

select is_empty(
  $$select id from public.results where course_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$,
  'results go with their Course');

select * from finish();
rollback;
