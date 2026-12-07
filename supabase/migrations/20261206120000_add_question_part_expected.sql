-- The expected answer of a part (#534): what a full answer holds, as one to
-- three points the AI writes when it asks. The Chat shows them once the part
-- is graded. Null for parts asked before.

alter table public.question_parts
  add column expected text[] check (
    expected is null
    or (
      cardinality(expected) between 1 and 3
      and char_length(expected[1]) <= 300
      and coalesce(char_length(expected[2]), 0) <= 300
      and coalesce(char_length(expected[3]), 0) <= 300
    )
  );

grant insert (expected) on table public.question_parts to authenticated;
