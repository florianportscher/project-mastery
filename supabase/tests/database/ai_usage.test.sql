-- Row Level Security tests for public.ai_usage, the record of every AI call
-- made for a Student. Run with `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

-- Two Students. The signup trigger creates their profiles.
insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com');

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
