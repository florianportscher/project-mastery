-- A session leads from step to step (#642). A session stores when the
-- Student pressed on from its chapter to the tasks, and the preparation
-- stores the need it prepares and its stage, so a failure keeps the need it
-- belongs to. Only columns are added; the existing policies cover them.

alter table public.sessions
  -- The Student's local day on which they pressed on from the chapter to its tasks; null before.
  add column chapter_read_on date;

grant update (chapter_read_on) on table public.sessions to authenticated;

alter table public.session_preparations
  -- The need being prepared, or the one a failed preparation failed on, as
  -- the next step names it; null when done or before the first need.
  add column need jsonb check (need is null or jsonb_typeof(need) = 'object'),
  -- How far the need is: its text is written, or checked.
  add column stage text check (stage in ('writing', 'checking'));
