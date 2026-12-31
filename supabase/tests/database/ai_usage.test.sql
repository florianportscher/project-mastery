-- Row Level Security tests for public.ai_usage, the record of every AI call
-- made for a Student. Run with `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

-- Two Students. The signup trigger creates their profiles.
insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com');

insert into public.courses (id, owner, name)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 'Hers'),
  ('bbbbbbbb-0000-4000-8000-000000000001', '22222222-2222-2222-2222-222222222222', 'His');

insert into public.ai_usage (owner, task, model_id, input_tokens, output_tokens, cost_usd)
values
  ('11111111-1111-1111-1111-111111111111', 'ingest', 'meta/muse-ember', 100, 50, 0.25),
  ('22222222-2222-2222-2222-222222222222', 'ingest', 'meta/muse-ember', 100, 50, 2);

select policies_are(
  'public',
  'ai_usage',
  array['Students can read their own AI usage'],
  'ai_usage has exactly the expected policies'
);

select throws_ok(
  $$insert into public.ai_usage (owner, task, model_id, input_tokens, output_tokens, cost_usd)
    values ('11111111-1111-1111-1111-111111111111', 'ingest', 'meta/muse-ember', 1, 1, -1)$$,
  '23514', null, 'a cost cannot be negative'
);

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok('select * from public.ai_usage', '42501', null, 'anon has no access to AI usage');

set local role authenticated;
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

select results_eq(
  'select cost_usd from public.ai_usage',
  $$values (0.25::numeric)$$,
  'a Student only sees their own usage'
);
select throws_ok(
  $$insert into public.ai_usage (owner, task, model_id, input_tokens, output_tokens, cost_usd)
    values ('11111111-1111-1111-1111-111111111111', 'ingest', 'meta/muse-ember', 1, 1, 0)$$,
  '42501', null, 'a Student cannot add usage'
);
select throws_ok('update public.ai_usage set cost_usd = 0', '42501', null, 'a Student cannot change usage');
select throws_ok('delete from public.ai_usage', '42501', null, 'a Student cannot delete usage');

-- A dictation is recorded by the Student's own request, through functions.
select lives_ok(
  $$select public.begin_dictation('m', 0.01, '{}', 'aaaaaaaa-0000-4000-8000-000000000001')$$,
  'a Student records what they dictate');
select results_eq(
  $$select owner, task, cost_usd from public.ai_usage where model_id = 'm'$$,
  $$values ('11111111-1111-1111-1111-111111111111'::uuid, 'transcribe', 0.01::numeric)$$,
  'as their own, with its cost before it ends');
select public.finish_dictation(id, '{"a": 1}') from public.ai_usage where model_id = 'm';
select public.finish_dictation(id, '{"a": 2}', 0, 'again') from public.ai_usage where model_id = 'm';
select results_eq(
  $$select cost_usd, failure, finished_at is not null from public.ai_usage where model_id = 'm'$$,
  $$values (0.01::numeric, null::text, true)$$, 'which ends once and keeps its cost');
select throws_ok(
  $$select public.begin_dictation('m', -1, '{}')$$,
  '23514', null, 'and cannot win back money');
select public.begin_dictation('other', 0, '{}', 'bbbbbbbb-0000-4000-8000-000000000001');
select results_eq(
  $$select course_id from public.ai_usage where model_id = 'other'$$,
  $$values (null::uuid)$$, 'nor count for another''s Course');
set local request.jwt.claims = '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
reset role;
select set_config('test.call', (select id::text from public.ai_usage where model_id = 'other'), true);
set local role authenticated;
select public.finish_dictation(current_setting('test.call')::uuid, '{}', 0, 'mine now');
reset role;
select is(
  (select failure from public.ai_usage where model_id = 'other'),
  null, 'another Student cannot end it');
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok(
  $$select public.begin_dictation('m', 0, '{}')$$,
  '42501', null, 'anon records nothing');

-- Deleting the account removes its usage only.
reset role;
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
select is(
  (select count(*)::int from public.ai_usage where owner = '11111111-1111-1111-1111-111111111111'),
  0, 'usage goes with the account'
);
select is(
  (select count(*)::int from public.ai_usage where owner = '22222222-2222-2222-2222-222222222222'),
  1, 'other Students'' usage stays'
);

select * from finish();
rollback;
