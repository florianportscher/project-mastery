-- The graph (#629): a Student keeps one graph for each of their own Courses,
-- reads and changes only their own, and it goes with its Course. Run with
-- `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;

select plan(6);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com');

insert into public.courses (id, owner, name)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Statistics'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 'Biology');

insert into public.graphs (course_id, owner)
values ('aaaaaaaa-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222');

set local role authenticated;
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

select lives_ok(
  $$insert into public.graphs (course_id, boxes)
    values ('aaaaaaaa-0000-0000-0000-000000000001', '[{"kcId": "k", "x": 0, "y": 0, "groupId": null}]')$$,
  'a Student adds the graph of their own Course');
select throws_ok(
  $$insert into public.graphs (course_id) values ('aaaaaaaa-0000-0000-0000-000000000001')$$,
  '23505', null, 'a Course has one graph');
select throws_ok(
  $$update public.graphs set boxes = '{}' where course_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$,
  '23514', null, 'boxes are a list');
select is(
  (select count(*)::int from public.graphs), 1,
  'a Student reads only their own graph');

update public.graphs set version = 9 where course_id = 'aaaaaaaa-0000-0000-0000-000000000002';
reset role;
select is(
  (select version from public.graphs where course_id = 'aaaaaaaa-0000-0000-0000-000000000002'), 1,
  'a Student cannot change another Student''s graph');

delete from public.courses where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select is(
  (select count(*)::int from public.graphs where course_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 0,
  'the graph goes with its Course');

select * from finish();
rollback;
