-- Quick questions (#626) are made on the Student's own request, while they
-- wait, so the request writes them with the Student's session client. A quick
-- question only shapes a chapter, so nothing is hidden in it; a Student can
-- add only quick questions, to their own session, with their own KCs.

create policy "Students can add quick questions to their own sessions"
on public.tasks for insert to authenticated
with check (
  (select auth.uid()) = owner
  and kind = 'quick'
  and exists (
    select 1 from public.sessions s
    where s.id = session_id
      and s.owner = (select auth.uid())
      and s.course_id = tasks.course_id
  )
);

grant insert (owner, course_id, session_id, kind, statement, choices, correct_choice)
  on table public.tasks to authenticated;

create policy "Students can link KCs to their own quick questions"
on public.task_kcs for insert to authenticated
with check (
  (select auth.uid()) = owner
  and exists (
    select 1 from public.tasks t
    where t.id = task_id and t.owner = (select auth.uid())
      and t.course_id = task_kcs.course_id
  )
  and exists (
    select 1 from public.kcs k
    where k.id = kc_id and k.course_id = task_kcs.course_id
  )
);

grant insert (task_id, kc_id, owner, course_id) on table public.task_kcs to authenticated;
