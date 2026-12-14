import {
  examJobs,
  finishPreparation,
  storeExamTask,
} from "@/features/tasks/workflows/exam-steps";
import { draftTasks, type Job } from "@/features/tasks/workflows/prepare-steps";
import { solveDraft } from "@/features/tasks/workflows/prepare-solve";

/** `tasks` drafts at most this many Exercises at once. */
const BATCH = 4;

/**
 * Prepares a Mock exam: one task per Exercise of the old exam, in
 * printed order. `tasks` drafts the steps of each, and `solve` works out
 * the ones whose solution isn't printed; if the program fails or the two
 * final answers differ, both run once more. After a second failure the last
 * round drafts the Exercise without a program: it stays as printed, with
 * steps and a solution in the AI's own numbers, and the AI is unsure of it.
 * A failed `tasks` call, the Daily limit or a failed last round fails the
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
        if (draft.ok && problem === null) {
          await storeExamTask(runId, job, draft);
        } else if (job.lastRound) {
          // Even the last round failed: nothing in the exam is guessed.
          await finishPreparation(runId, false);
          return;
        } else {
          again.push({
            ...job,
            retry: problem,
            lastRound: job.retry !== null,
          });
        }
      }
      pending = again;
    }
  }
  await finishPreparation(runId, true);
}
