-- Tests for public.clear_course_data. Run with `pnpm db:test`.
begin;
create extension if not exists pgtap with schema extensions;

select plan(22);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'clear-developer@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'clear-student@example.com');
update public.profiles set developer = true where id = '11111111-1111-1111-1111-111111111111';
insert into public.courses (id, owner, name)
values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 'Cleared'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '11111111-1111-1111-1111-111111111111', 'Untouched'),
  ('bbbbbbbb-0000-4000-8000-000000000001', '22222222-2222-2222-2222-222222222222', 'Of a Student');
-- The local database can hold other Courses.
create temporary view own_courses as
select * from public.courses
where owner in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222');
insert into public.course_files (course_id, owner, name, content)
select c.id, c.owner, f.name, '{}'
from own_courses as c,
  (values ('plan.json'), ('toc.md'), ('outline.json'), ('answers/map-part/a.json'), ('answers/outline/a.json'), ('chapters/t1.md')) as f (name);
insert into public.preparations (course_id, owner, status) select id, owner, 'ready' from own_courses;
insert into public.sessions (course_id, owner, kind, messages, working) select id, owner, 'briefing', '[]', false from own_courses;
insert into public.sessions (course_id, owner, kind, topic, step, working) select id, owner, 'topic', 't1', 'chapter', false from own_courses;
insert into public.sessions (course_id, owner, kind, topic, working) select id, owner, 'question', 't1', false from own_courses;
insert into public.tasks (course_id, owner, topic, kind, text, solution) select id, owner, 't1', 'try', 'Task', 'Solution' from own_courses;
insert into public.materials (id, owner, course_id, name, media_type, size_bytes, storage_path, parse_status, pages_total, pages_done)
select md5(c.id::text)::uuid, c.owner, c.id, 'Script', 'application/pdf', 1,
  c.owner || '/' || c.id || '/' || md5(c.id::text)::uuid, 'parsed', 1, 1
from own_courses as c;
insert into public.material_pages (owner, material_id, page_number, units) select owner, id, 1, '[]' from public.materials where course_id in (select id from own_courses);
insert into public.chunks (owner, course_id, material_id, position, page_from, page_to, label, markdown)
select owner, course_id, id, 0, 1, 1, 'content', 'Text' from public.materials where course_id in (select id from own_courses);
insert into public.ai_usage (id, owner, course_id, task, model_id, input_tokens, output_tokens, cost_usd)
select id, owner, id, 'map_part', 'm', 1, 1, 0.5 from own_courses;
insert into public.ai_call_contents (call_id, owner, course_id, request) select id, owner, id, '{}' from own_courses;
insert into public.events (owner, course_id, type) select owner, id, 'course_created' from own_courses;

create function pg_temp.files(course uuid) returns text language sql security definer as
$$ select coalesce(string_agg(name, ' ' order by name), '') from public.course_files where course_id = course $$;
create function pg_temp.left_over(course uuid) returns text language sql security definer as $$
  select concat_ws(' ',
    (select count(*) from public.sessions where course_id = course),
    (select count(*) from public.tasks where course_id = course),
    (select count(*) from public.preparations where course_id = course and status <> 'cleared'),
    (select count(*) from public.chunks where course_id = course),
    (select count(*) from public.material_pages as g join public.materials as m on m.id = g.material_id where m.course_id = course),
    (select count(*) from public.ai_call_contents where course_id = course),
    (select count(*) from public.events where course_id = course),
    (select count(*) from public.ai_usage where course_id = course),
    (select parse_status || pages_done from public.materials where course_id = course))
$$;
grant execute on function pg_temp.files(uuid), pg_temp.left_over(uuid) to authenticated;

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok(
  $$select public.clear_course_data('aaaaaaaa-0000-4000-8000-000000000001', 'plan')$$,
  '42501', null, 'anon cannot clear anything');

set local role authenticated;
set local request.jwt.claims = '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
select is(public.clear_course_data('bbbbbbbb-0000-4000-8000-000000000001', 'reading'), 'not_found', 'without the flag nobody clears their own Course');

set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select is(public.clear_course_data('bbbbbbbb-0000-4000-8000-000000000001', 'reading'), 'not_found', 'a developer cannot clear another''s Course');
select is(pg_temp.left_over('bbbbbbbb-0000-4000-8000-000000000001'), '3 1 1 1 1 1 1 1 parsed1', 'and nothing of it is gone');
select throws_ok(
  $$select public.clear_course_data('aaaaaaaa-0000-4000-8000-000000000001', 'files')$$,
  '22023', null, 'unknown data is refused');

update public.sessions set working = true, heartbeat_at = now() where course_id = 'aaaaaaaa-0000-4000-8000-000000000001';
select is(public.clear_course_data('aaaaaaaa-0000-4000-8000-000000000001', 'plan'), 'busy', 'nothing is cleared while the tutor replies');
update public.sessions set working = false where course_id = 'aaaaaaaa-0000-4000-8000-000000000001';
update public.preparations set status = 'running', heartbeat_at = now() where course_id = 'aaaaaaaa-0000-4000-8000-000000000001';
select is(public.clear_course_data('aaaaaaaa-0000-4000-8000-000000000001', 'topics'), 'busy', 'nor while it is prepared');
update public.preparations set heartbeat_at = now() - interval '16 minutes' where course_id = 'aaaaaaaa-0000-4000-8000-000000000001';

select is(public.clear_course_data('aaaaaaaa-0000-4000-8000-000000000001', 'learning'), 'cleared', 'a preparation that died blocks nothing');
select is(pg_temp.files('aaaaaaaa-0000-4000-8000-000000000001'), 'answers/map-part/a.json answers/outline/a.json outline.json plan.json toc.md', 'the chapters are gone, the plan stays');
select is(pg_temp.left_over('aaaaaaaa-0000-4000-8000-000000000001'), '1 0 1 1 1 1 1 1 parsed1', 'with them go the tasks and the topic sessions, the briefing stays');
select is(public.clear_course_data('aaaaaaaa-0000-4000-8000-000000000001', 'plan'), 'cleared', 'the plan can be cleared next');
select is(pg_temp.files('aaaaaaaa-0000-4000-8000-000000000001'), 'answers/map-part/a.json answers/outline/a.json outline.json toc.md', 'the plan is gone, the topics stay');
select is(pg_temp.left_over('aaaaaaaa-0000-4000-8000-000000000001'), '0 0 1 1 1 1 1 1 parsed1', 'with the plan goes the briefing');

select public.clear_course_data('aaaaaaaa-0000-4000-8000-000000000001', 'topics');
select is(pg_temp.files('aaaaaaaa-0000-4000-8000-000000000001'), 'answers/outline/a.json', 'of the topics only the lists of the Materials stay');
select public.clear_course_data('aaaaaaaa-0000-4000-8000-000000000001', 'preparation');
select is(pg_temp.files('aaaaaaaa-0000-4000-8000-000000000001'), '', 'the whole preparation leaves no file');
select is(pg_temp.left_over('aaaaaaaa-0000-4000-8000-000000000001'), '0 0 0 1 1 1 1 1 parsed1', 'and the text of the Materials stays');
reset role;
update public.materials set parse_status = 'parsing', heartbeat_at = now() - interval '2 hours' where course_id = 'aaaaaaaa-0000-4000-8000-000000000001';
set local role authenticated;
select is(public.clear_course_data('aaaaaaaa-0000-4000-8000-000000000001', 'reading'), 'reading', 'the text stays while a Material is read, also by a stuck parse');
select is((select attempt from public.preparations where course_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 1, 'a cleared preparation keeps its count of attempts');
reset role;
update public.materials set parse_status = 'parsed' where course_id = 'aaaaaaaa-0000-4000-8000-000000000001';
set local role authenticated;
select public.clear_course_data('aaaaaaaa-0000-4000-8000-000000000001', 'reading');
select is(pg_temp.left_over('aaaaaaaa-0000-4000-8000-000000000001'), '0 0 0 0 0 1 1 1 not_parsed0', 'without its text a Material can be parsed again');
select public.clear_course_data('aaaaaaaa-0000-4000-8000-000000000001', 'record');
select is(pg_temp.left_over('aaaaaaaa-0000-4000-8000-000000000001'), '0 0 0 0 0 0 0 1 not_parsed0', 'of the record only the cost stays');

select is(pg_temp.left_over('aaaaaaaa-0000-4000-8000-000000000002'), '3 1 1 1 1 1 1 1 parsed1', 'another Course of the developer is untouched');
select is(pg_temp.files('aaaaaaaa-0000-4000-8000-000000000002'), 'answers/map-part/a.json answers/outline/a.json chapters/t1.md outline.json plan.json toc.md', 'also its files');

select * from finish();
rollback;
