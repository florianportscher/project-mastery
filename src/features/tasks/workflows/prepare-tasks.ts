import {
  chooseJobs,
  draftTasks,
  solveDraft,
  storeTask,
  type Job,
  type PrepareRequest,
} from "@/features/tasks/workflows/prepare-steps";

/**
 * Each job's first draft and one more, and an Exercise that waits gets one
 * draft of the next that fits.
 */
const MOST_ROUNDS = 3;

/**
 * Prepares up to four tasks of a session (#627): picks a real Exercise or a
 * new task for each group of KCs, drafts all of them with one `tasks`
 * call, and has `solve` work out each one whose solution isn't printed
 * without seeing it. Code compares the two final answers. If they differ,
 * both calls run once more; if they still differ, a new task is dropped and
 * an Exercise waits while the next one that fits is used. The Student's own
 * exercise (#628) is kept with its second draft. A group an open task of
 * the session already covers is skipped, so preparing again makes no call.
 * A failed `tasks` call or the Daily limit ends it; what was stored stays.
 * False when it ended so.
 */
export async function prepareTasks(request: PrepareRequest): Promise<boolean> {
  "use workflow";
  const waiting: string[] = [];
  let jobs = await chooseJobs(request, waiting);
  for (let round = 0; round < MOST_ROUNDS && jobs.length > 0; round += 1) {
    const drafts = await draftTasks({ sessionId: request.sessionId }, jobs);
    if (!drafts) return false;
    const next: Job[] = [];
    const rechoose: string[][] = [];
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
      // The Student's own exercise can't be replaced: its second draft stays.
      const ownAgain = job.choice.kind === "own" && job.retry !== null;
      if (draft.ok && (problem === null || ownAgain)) {
        await storeTask(request.sessionId, job, draft);
      } else if (job.retry === null) {
        next.push({ ...job, retry: problem });
      } else if (job.choice.kind === "exercise") {
        waiting.push(job.choice.exerciseId);
        rechoose.push(job.kcIds);
      }
    }
    if (rechoose.length > 0) {
      // Neither a waiting Exercise nor one still drafted is chosen again.
      const drafting = next.flatMap((j) =>
        j.choice.kind === "exercise" ? [j.choice.exerciseId] : [],
      );
      next.push(
        ...(await chooseJobs(
          {
            sessionId: request.sessionId,
            groups: rechoose,
            earlier: request.earlier,
          },
          [...waiting, ...drafting],
        )),
      );
    }
    jobs = next;
  }
  return true;
}
