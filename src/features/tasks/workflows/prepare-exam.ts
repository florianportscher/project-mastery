import {
  examJobs,
  finishPreparation,
  storeExamTask,
} from "@/features/tasks/workflows/exam-steps";
import {
  draftTasks,
  solveDraft,
  type Job,
} from "@/features/tasks/workflows/prepare-steps";

/** `tasks` drafts at most this many Exercises at once. */
const BATCH = 4;

/**
 * Prepares a Mock exam (#630): one task per Exercise of the old exam, in
 * printed order. `tasks` drafts the steps of each, and `solve` works out
 * the ones whose solution isn't printed; if the two final answers differ,
 * both run once more. An Exercise whose solutions still differ, or whose
 * draft failed twice, is kept as printed, and the AI is unsure of it: the
 * exam stays as it was. A failed `tasks` call or the Daily limit fails the
 * preparation; what was stored stays and is used again by the next run.
 */
export async function prepareExamRun(runId: string): Promise<void> {
  "use workflow";
  const jobs = await examJobs(runId);
  if (!jobs) return;
  const holder = { examRunId: runId };
  for (let start = 0; start < jobs.length; start += BATCH) {
    let pending: Job[] = jobs.slice(start, start + BATCH);
    while (pending.length > 0) {
      const drafts = await draftTasks(holder, pending);
      if (!drafts) {
        await finishPreparation(runId, false);
        return;
      }
      const again: Job[] = [];
      for (const [index, job] of pending.entries()) {
        const draft = drafts[index]!;
        let problem = draft.ok ? null : draft.error;
        if (draft.ok && draft.compare) {
          const compared = await solveDraft(holder, draft);
          if (!compared.agreed) problem = compared.problem;
        }
        if (problem !== null && job.retry === null) {
          again.push({ ...job, retry: problem });
        } else {
          await storeExamTask(runId, job, draft.ok ? draft : null, problem);
        }
      }
      pending = again;
    }
  }
  await finishPreparation(runId, true);
}
