import {
  chooseJobs,
  draftTasks,
  markStage,
  storeTask,
  type Job,
  type PrepareRequest,
} from "@/features/tasks/workflows/prepare-steps";
import { solveDraft } from "@/features/tasks/workflows/prepare-solve";

/** A job's first draft, its retry and its last round without a program. */
const MOST_ROUNDS = 3;

/**
 * Prepares up to four tasks of a session: picks a real Exercise or a
 * new task for each group of KCs, drafts all of them with one `tasks`
 * call, and has `solve` work out each one whose solution isn't printed
 * without seeing it. Code compares the two final answers. If the program
 * fails or they differ, both calls run once more; if that fails too, the
 * last round drafts the job without a program: a new task without numbers,
 * the Student's own exercise as sent with the AI's own numbers and marked
 * unsure. An Exercise of the session waits instead, and its KCs get a new
 * task without numbers. A group an open task of the session already covers
 * is skipped, so preparing again makes no call. A failed `tasks` call, the
 * Daily limit or a failed last round ends it; what was stored stays. False
 * when it ended so.
 */
export async function prepareTasks(request: PrepareRequest): Promise<boolean> {
  "use workflow";
  let jobs = await chooseJobs(request, []);
  let complete = true;
  for (let round = 0; round < MOST_ROUNDS && jobs.length > 0; round += 1) {
    if (round > 0) await markStage(request.sessionId, "writing");
    const drafts = await draftTasks({ sessionId: request.sessionId }, jobs);
    if (!drafts) return false;
    if (drafts.some((draft) => draft.ok && draft.compare))
      await markStage(request.sessionId, "checking");
    const next: Job[] = [];
    for (const [index, job] of jobs.entries()) {
      const draft = drafts[index]!;
      let problem = draft.ok ? null : draft.error;
      if (draft.ok && draft.compare) {
        const compared = await solveDraft(
          { sessionId: request.sessionId },
          draft,
        );
        if (!compared.agreed) problem = compared.problem;
      }
      if (draft.ok && problem === null) {
        await storeTask(request.sessionId, job, draft);
      } else if (job.lastRound) {
        complete = false;
      } else if (job.retry === null) {
        next.push({ ...job, retry: problem });
      } else if (job.choice.kind === "exercise") {
        next.push({
          ...job,
          choice: { kind: "new", modelExerciseId: job.choice.exerciseId },
          retry: problem,
          lastRound: true,
        });
      } else {
        next.push({ ...job, retry: problem, lastRound: true });
      }
    }
    jobs = next;
  }
  return complete;
}
