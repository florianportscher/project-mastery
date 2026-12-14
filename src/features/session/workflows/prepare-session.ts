import {
  endPreparation,
  findNeed,
  startSessionChapter,
  startTasks,
  writeQuick,
  type PreparationRequest,
} from "@/features/session/workflows/prepare-steps";

/** Each need is tried this often before the page offers Try again. */
const TRIES = 2;
/** A run fills at most this many needs; the next page view starts another. */
const MOST_FILLS = 8;

/**
 * Prepares what the open session of a Course needs for its next steps
 * (#628): its quick questions, its chapter, the chapter's tasks or the tasks
 * from earlier days, one need after the other, until nothing is missing.
 * It only fills gaps, so a run with nothing to do makes no call. A need
 * still missing after two tries fails the preparation, and the page offers
 * Try again. One runs per Course at a time: `queue_session_preparation`
 * guards it.
 */
export async function prepareSession(
  request: PreparationRequest,
): Promise<void> {
  "use workflow";
  let last = "";
  let tries = 0;
  try {
    for (let fill = 0; fill < MOST_FILLS; fill += 1) {
      const found = await findNeed(request);
      if (!found) break;
      const key = JSON.stringify(found);
      tries = key === last ? tries + 1 : 1;
      last = key;
      if (tries > TRIES) {
        await endPreparation(request.courseId, "failed");
        return;
      }
      const { sessionId, need } = found;
      if (need.kind === "quick") await writeQuick(sessionId, need);
      else if (need.kind === "chapter")
        await startSessionChapter(sessionId, need);
      else await (await startTasks(sessionId, need)).returnValue;
    }
    await endPreparation(request.courseId, "done");
  } catch (error) {
    console.error("Preparing the session failed:", error);
    await endPreparation(request.courseId, "failed");
  }
}
