-- Feedback and help (#627) run directly, while the Student waits, on the
-- Student's session client: the request stores what the AI read, the help
-- and the judgement on the Student's own answer. A Student who changed them
-- by hand would only mislead themselves, as with the results they add.

create policy "Students can change their own answers"
on public.answers for update to authenticated
using ((select auth.uid()) = owner)
with check ((select auth.uid()) = owner);

grant update (text, photos, read, help, judgement, correction, corrected_judgement)
  on table public.answers to authenticated;
