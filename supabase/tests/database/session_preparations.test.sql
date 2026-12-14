-- Sessions (#628): one preparation runs per Course, a lost one is taken over,
-- a Student rates their own session and adds own exercises only to their own
-- sessions, without steps. Run with `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com');

insert into public.courses (id, owner, name)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Statistics'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 'Biology');

insert into public.sessions (id, owner, course_id, started_on)
values
  ('eeeeeeee-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
    'aaaaaaaa-0000-0000-0000-000000000001', '2026-12-13'),
  ('eeeeeeee-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222',
    'aaaaaaaa-0000-0000-0000-000000000002', '2026-12-13');

set local role authenticated;
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

select is(public.queue_session_preparation('aaaaaaaa-0000-0000-0000-000000000001'), true,
  'the first call starts the preparation');
select is(public.queue_session_preparation('aaaaaaaa-0000-0000-0000-000000000001'), false,
  'a second call while it runs starts none');
select is(public.queue_session_preparation('aaaaaaaa-0000-0000-0000-000000000002'), false,
  'another Student''s Course is not prepared');

reset role;
update public.session_preparations set started_at = now() - interval '20 minutes';
set local role authenticated;

select is(public.queue_session_preparation('aaaaaaaa-0000-0000-0000-000000000001'), true,
  'a preparation lost for 15 minutes is taken over');
select is(public.record_session_preparation_start_failure('aaaaaaaa-0000-0000-0000-000000000001'), true,
  'a preparation that could not start is failed');

select lives_ok(
  $$update public.sessions set rating = 4, rating_note = 'Clear.'$$,
  'a Student rates their own session');
select throws_ok(
  $$update public.sessions set rating = 6$$,
  '23514', null, 'a rating is 1 to 5');
select lives_ok(
  $$insert into public.tasks (owner, course_id, session_id, kind, statement)
    values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001',
      'eeeeeeee-0000-0000-0000-000000000001', 'own', 'Compute p.')$$,
  'a Student adds an own exercise to their own session');
select throws_ok(
  $$insert into public.tasks (owner, course_id, session_id, kind, statement)
    values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000002',
      'eeeeeeee-0000-0000-0000-000000000002', 'own', 'Name a cell.')$$,
  '42501', null, 'a Student cannot add an exercise to another Student''s session');

select * from finish();
rollback;
