-- After the chapter: explaining the topic from memory, and new tasks until one
-- is solved without help (docs/rebuild.md, step 3.4). And dictation.

-- 1. Steps -------------------------------------------------------------------

alter table public.sessions drop constraint sessions_step_check;
alter table public.sessions add constraint sessions_step_check
  check (step in ('try', 'chapter', 'explain', 'practise', 'read', 'helped', 'solved'));
comment on column public.sessions.step is 'Of a topic session: try (a task before the chapter), chapter (it is written or being read), explain (the Student explains the topic from memory), practise (they solve new tasks), read (they left the topic after the chapter), helped (they solved a task with help) or solved (they solved a task without help, which finishes the topic).';

-- 2. Tasks -------------------------------------------------------------------

alter table public.tasks drop constraint tasks_kind_check;
alter table public.tasks add constraint tasks_kind_check
  check (kind in ('try', 'explain', 'practise'));
alter table public.tasks
  alter column owner set default auth.uid(),
  alter column solution set default '',
  add column earlier jsonb not null default '[]' check (jsonb_typeof(earlier) = 'array'),
  add column given_up_at timestamptz;

comment on column public.tasks.kind is 'try: before the chapter of its topic. explain: the question of the topic, which the Student answers from memory after the chapter. practise: a new task after that.';
comment on column public.tasks.solution is 'Made by the AI before the Student sees the task; empty for an explanation. Not readable for them until they give the task up (given_up_solution).';
comment on column public.tasks.earlier is 'Earlier answers to it, each {"answer", "verdict", "feedback"}: an answer that didn''t solve it moves here, and the task is open again.';
comment on column public.tasks.given_up_at is 'When the Student gave it up, or skipped the explanation. It stays not solved.';
comment on column public.tasks.helped is 'Whether the Student had help with it: they asked the tutor, opened the chapter, or read what was wrong with an earlier answer. Solving it doesn''t finish the topic then.';

grant select (earlier, given_up_at), update (given_up_at) on table public.tasks to authenticated;
grant insert (course_id, topic, kind, text) on table public.tasks to authenticated;

drop policy "Students can answer their own open tasks" on public.tasks;
create policy "Students can answer their own open tasks"
on public.tasks for update to authenticated
using ((select auth.uid()) = owner and answer is null and given_up_at is null)
with check ((select auth.uid()) = owner);

-- An explanation has no solution to make first, so no model has to give it.
create policy "Students can begin to explain a topic"
on public.tasks for insert to authenticated
with check (
  (select auth.uid()) = owner
  and kind = 'explain'
  and exists (
    select 1 from public.courses
    where courses.id = tasks.course_id and courses.owner = (select auth.uid())
  )
);

create function public.given_up_solution(task_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select t.solution
  from public.tasks as t
  where t.id = given_up_solution.task_id
    and t.owner = (select auth.uid())
    and t.given_up_at is not null;
$$;
comment on function public.given_up_solution(uuid) is 'The prepared solution of a task that the caller gave up; null for any other.';
revoke execute on function public.given_up_solution(uuid) from public, anon;
grant execute on function public.given_up_solution(uuid) to authenticated;

-- 3. Dictation ---------------------------------------------------------------

-- The one AI call made while a Student waits, so there is no background job
-- with rights of its own to record it. The cost is stored before the call and
-- can't be changed after it, so they can only add to their own.
create function public.begin_dictation(
  model_id text,
  cost_usd numeric,
  request jsonb,
  course_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := (select auth.uid());
  v_course uuid;
  v_call uuid;
begin
  if v_owner is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  -- One that was deleted meanwhile, or is another's, is not named.
  select c.id into v_course
  from public.courses as c
  where c.id = begin_dictation.course_id and c.owner = v_owner;

  insert into public.ai_usage (
    owner, task, model_id, input_tokens, output_tokens, cost_usd, course_id
  )
  values (
    v_owner, 'transcribe', begin_dictation.model_id, 0, 0,
    begin_dictation.cost_usd, v_course
  )
  returning id into v_call;

  insert into public.ai_call_contents (call_id, owner, course_id, request)
  values (v_call, v_owner, v_course, begin_dictation.request);
  return v_call;
end;
$$;
comment on function public.begin_dictation(text, numeric, jsonb, uuid) is 'Records a dictation of the caller with its cost before it is sent, never the recording.';
revoke execute on function public.begin_dictation(text, numeric, jsonb, uuid) from public, anon;
grant execute on function public.begin_dictation(text, numeric, jsonb, uuid) to authenticated;

create function public.finish_dictation(
  call_id uuid,
  response jsonb,
  gateway_cost_usd numeric default null,
  failure text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ai_usage as u
  set finished_at = now(),
      gateway_cost_usd = finish_dictation.gateway_cost_usd,
      failure = left(finish_dictation.failure, 2000)
  where u.id = finish_dictation.call_id
    and u.owner = (select auth.uid())
    and u.task = 'transcribe'
    and u.finished_at is null;
  if found then
    update public.ai_call_contents as c
    set response = finish_dictation.response
    where c.call_id = finish_dictation.call_id;
  end if;
end;
$$;
comment on function public.finish_dictation(uuid, jsonb, numeric, text) is 'Adds the text, or why it failed, to a dictation of the caller. Once, and never its cost.';
revoke execute on function public.finish_dictation(uuid, jsonb, numeric, text) from public, anon;
grant execute on function public.finish_dictation(uuid, jsonb, numeric, text) to authenticated;

-- 4. Events a Student causes --------------------------------------------------

drop policy "Students can add their own events" on public.events;
create policy "Students can add their own events"
on public.events for insert to authenticated
with check (
  (select auth.uid()) = owner
  and type in (
    'course_created', 'course_renamed', 'course_deleted',
    'material_uploaded', 'material_renamed', 'material_moved',
    'material_opened', 'material_deleted', 'parse_requested',
    'preparation_requested', 'briefing_opened', 'message_sent',
    'reply_requested', 'plan_confirmed',
    'topic_opened', 'task_answered', 'try_skipped', 'chapter_requested',
    'passage_marked', 'chapter_read', 'topic_retried',
    'topics_change_requested', 'new_material_seen',
    'explanation_begun', 'explanation_skipped', 'chapter_reopened',
    'task_requested', 'task_given_up', 'topic_left'
  )
  and (
    material_id is null
    or exists (
      select 1 from public.materials
      where materials.id = events.material_id
        and materials.owner = (select auth.uid())
        and materials.course_id = events.course_id
    )
  )
  and (
    course_id is null
    or exists (
      select 1 from public.courses
      where courses.id = events.course_id and courses.owner = (select auth.uid())
    )
  )
);

-- Two presses at once begin one explanation.
create unique index tasks_one_open_explanation
  on public.tasks (course_id, owner, topic)
  where kind = 'explain' and answer is null and given_up_at is null;
