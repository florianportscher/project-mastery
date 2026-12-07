import type { AnswerCheck } from "@/features/knowledge-map";
import type {
  AttemptHelp,
  AttemptResult,
} from "@/features/study/domain/replay";

/**
 * The rules a graded answer goes through, in a Chat's `grade` and in a Mock
 * exam: the answer check's cap on a result, the help a Part got from the
 * Student's presses, and one Attempt per KC from its Parts.
 */

/**
 * The worst check of the final values against their keys; null when there
 * are no keys.
 */
export type FinalValueCheck = AnswerCheck | null;

/**
 * Whether `given` holds each of a Question's part positions (`expected`)
 * once and nothing else, as a Submit's answers and `grade`'s results must.
 */
export const eachPositionOnce = (given: number[], expected: number[]) =>
  new Set(given).size === given.length &&
  given.length === expected.length &&
  given.every((position) => expected.includes(position));

/** A result after the check: a mismatch turns `full` into `partial`. */
export const checkedResult = <Result extends AttemptResult | "unanswered">(
  result: Result,
  check: FinalValueCheck,
): Result | "partial" =>
  check === "mismatch" && result === "full" ? "partial" : result;

/** The Attempt a graded answer stores for one KC. */
export type KcAttempt = {
  kcId: string;
  result: AttemptResult;
  help: AttemptHelp;
};

const HELP_LEVEL: Record<AttemptHelp, number> = {
  none: 0,
  some: 1,
  solution_shown: 2,
};

/**
 * The help a part got, from the Student's presses: a shown solution is
 * `solution_shown`, a hint at least `some`, otherwise what `grade` says.
 */
export function partHelp(
  part: { hints: number; solutionShown: boolean },
  graded: AttemptHelp,
): AttemptHelp {
  if (part.solutionShown) return "solution_shown";
  if (part.hints > 0 && HELP_LEVEL[graded] < HELP_LEVEL.some) return "some";
  return graded;
}

const SEVERITY: Record<AttemptResult, number> = {
  wrong: 0,
  partial: 1,
  full: 2,
};

/**
 * One Attempt per live KC of the question: the worst result of its answered
 * parts. A KC with only unanswered parts, a retired KC and a deleted one get
 * none.
 */
export function attemptsFromParts(
  questionParts: Array<{ position: number; kcId: string | null }>,
  graded: Array<{ position: number; result: AttemptResult | "unanswered" }>,
  liveKcIds: string[],
  helpOf: Map<number, AttemptHelp>,
): KcAttempt[] {
  const worst = new Map<string, AttemptResult>();
  const help = new Map<string, AttemptHelp>();
  for (const { position, kcId } of questionParts) {
    const result = graded.find((part) => part.position === position)?.result;
    if (!kcId || !liveKcIds.includes(kcId)) continue;
    if (result === undefined || result === "unanswered") continue;
    const before = worst.get(kcId);
    if (before === undefined || SEVERITY[result] < SEVERITY[before]) {
      worst.set(kcId, result);
    }
    // The most help of its parts.
    const given = helpOf.get(position) ?? "none";
    if (HELP_LEVEL[given] > HELP_LEVEL[help.get(kcId) ?? "none"]) {
      help.set(kcId, given);
    }
  }
  return [...worst].map(([kcId, result]) => ({
    kcId,
    result,
    help: help.get(kcId) ?? "none",
  }));
}
