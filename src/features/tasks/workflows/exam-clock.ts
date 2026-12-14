import { sleep } from "workflow";
import { GRACE_MS } from "@/features/tasks/domain/exam";
import {
  examAnswersToJudge,
  examClockEnd,
  finishGrading,
  handInByClock,
  judgeExamTask,
} from "@/features/tasks/workflows/exam-steps";

/**
 * The clock of a started Mock exam (#630): it sleeps until a minute after
 * zero and hands in what is stored, unless the Student did. Only the hand-in
 * that wins starts the feedback, so it counts once.
 */
export async function runExamClock(runId: string): Promise<void> {
  "use workflow";
  const endsAt = await examClockEnd(runId);
  if (!endsAt) return;
  await sleep(new Date(Date.parse(endsAt) + GRACE_MS));
  if (await handInByClock(runId)) await grade(runId);
}

/** The feedback on a Mock exam the Student handed in. */
export async function gradeExamRun(runId: string): Promise<void> {
  "use workflow";
  await grade(runId);
}

/**
 * One `feedback` call per answered task; a task without an answer stays
 * open without a call, and a failed one leaves the others alone.
 */
async function grade(runId: string): Promise<void> {
  const toJudge = await examAnswersToJudge(runId);
  if (!toJudge) return;
  for (const taskId of toJudge.taskIds) {
    await judgeExamTask(taskId, toJudge.day);
  }
  await finishGrading(runId);
}
