-- Some AI calls can be left out, such as the check of a chapter's facts. A
-- developer switches them on or off for their own account; null is the app's
-- default.

alter table public.ai_task_settings add column enabled boolean;

grant insert (enabled), update (enabled)
  on table public.ai_task_settings to authenticated;

comment on table public.ai_task_settings is 'A developer''s own model, effort and prompt for an AI task, and whether an optional one runs, for the calls of their account. Null means the app''s default. Ignored when the account has lost the developer flag.';
