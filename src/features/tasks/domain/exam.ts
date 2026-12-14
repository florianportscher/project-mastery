import type { JudgedStep, TaskStep } from "@/features/tasks/domain/verdicts";

/**
 * The rules of a Mock exam (#630) in code: its clock, whether an exam is
 * still unseen, and the result of each task.
 */

/** Answers still arrive this long after the clock reaches zero. */
export const GRACE_MS = 60_000;

/** When the clock reaches zero: the server's start time plus the minutes. */
export function examEndsAt(startedAt: string, minutes: number): Date {
  return new Date(Date.parse(startedAt) + minutes * 60_000);
}

/** Whether a run takes answers at `now`: started, not handed in, in time. */
export function takesAnswers(
  run: { startedAt: string | null; minutes: number; handedInAt: string | null },
  now: Date,
): boolean {
  if (!run.startedAt || run.handedInAt) return false;
  return (
    now.getTime() <= examEndsAt(run.startedAt, run.minutes).getTime() + GRACE_MS
  );
}

/** An exam is unseen while it is Reserved and no run of it was handed in. */
export function isUnseen(
  exam: { reserved: boolean },
  runs: ReadonlyArray<{ handedInAt: string | null }>,
): boolean {
  return exam.reserved && !runs.some((run) => run.handedInAt !== null);
}

export type TaskResult = "right" | "partly" | "wrong" | "open";

/**
 * A task's result from its steps: right when all are right or slips, wrong
 * when none is, else partly right. Open when it was not reached, or when
 * nothing of it could be judged.
 */
export function taskResult(
  steps: readonly TaskStep[],
  judgement: readonly JudgedStep[] | null,
): TaskResult {
  if (!judgement || steps.length === 0) return "open";
  const good = steps.filter((_, i) => {
    const line = judgement.find((l) => l.step === i);
    return line?.judgement === "right" || line?.judgement === "slip";
  }).length;
  if (good === steps.length) return "right";
  return good === 0 ? "wrong" : "partly";
}

/**
 * The judgement that counts for a task whose two solutions still differ:
 * the AI may be wrong about it, so a step it judged wrong stays open.
 */
export function unsureJudgement(
  judgement: readonly JudgedStep[],
): JudgedStep[] {
  return judgement.map((line) =>
    line.judgement === "wrong" ? { ...line, judgement: "open" } : line,
  );
}
