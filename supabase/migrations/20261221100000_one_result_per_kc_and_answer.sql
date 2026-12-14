-- A KC gets one counting verdict from an answer, however many requests
-- settle it at once. A dispute sets `disputed`, and the new verdict follows.
create unique index results_answer_kc_counting_idx
on public.results (answer_id, kc_id)
where not disputed;

-- A task has one answer: two requests at once share it, so one of them wins
-- the judgement.
create unique index answers_one_per_task_idx on public.answers (task_id);
drop index public.answers_task_id_idx;
