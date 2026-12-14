-- Mock exams (#630): a Student sits only their own confirmed old exams, has
-- one run per Course that isn't handed in, drops one only before its start,
-- and the run goes with its Course. Run with `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;

select plan(7);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com');

insert into public.courses (id, owner, name)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Statistics'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 'Biology');

insert into public.exams (id, owner, course_id, name, position, confirmed)
values
  ('eeeeeeee-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001', 'Exam 2024', 0, true),
  ('eeeeeeee-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001', 'Not an exam', 1, false),
  ('eeeeeeee-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222222', 'aaaaaaaa-0000-0000-0000-000000000002', 'Bob''s exam', 0, true);

insert into public.exam_runs (id, owner, course_id, exam_id, minutes, prepared_at, started_at, started_on)
values ('bbbbbbbb-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222222', 'aaaaaaaa-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000003', 90, now(), now(), '2026-12-14');

set local role authenticated;
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

select lives_ok(
  $$insert into public.exam_runs (course_id, exam_id, minutes)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 90)$$,
  'a Student sits a confirmed old exam of their own Course');
select throws_ok(
  $$insert into public.exam_runs (course_id, exam_id, minutes)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000002', 90)$$,
  '42501', null, 'only a confirmed old exam can be sat');
select is(
  (select count(*)::int from public.exam_runs), 1,
  'a Student reads only their own runs');

reset role;
update public.exam_runs set prepared_at = now() where course_id = 'aaaaaaaa-0000-0000-0000-000000000001';
set local role authenticated;

select throws_ok(
  $$insert into public.exam_runs (course_id, exam_id, minutes)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 90)$$,
  '23505', null, 'one run per Course is not handed in yet');

update public.exam_runs set started_at = now(), started_on = '2026-12-14'
where course_id = 'aaaaaaaa-0000-0000-0000-000000000001';
delete from public.exam_runs where course_id = 'aaaaaaaa-0000-0000-0000-000000000001';
select is(
  (select count(*)::int from public.exam_runs), 1,
  'a started run cannot be dropped');

update public.exam_runs set handed_in_at = now()
where id = 'bbbbbbbb-0000-0000-0000-000000000003';
reset role;
select is(
  (select handed_in_at from public.exam_runs where id = 'bbbbbbbb-0000-0000-0000-000000000003'), null,
  'a Student cannot hand in another Student''s run');

delete from public.courses where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select is(
  (select count(*)::int from public.exam_runs where course_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 0,
  'the run goes with its Course');

select * from finish();
rollback;
