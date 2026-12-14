import type {
  JudgedStep,
  StepJudgement,
} from "@/features/tasks/domain/verdicts";

/** What the page calls each judgement of a step. */
export const STEP_LABELS: Record<StepJudgement, string> = {
  right: "Right",
  slip: "Right, with a slip",
  wrong: "Not right",
  open: "Missing",
};

/** The judged steps of one part, in the task's order. */
export type PartFeedback = {
  /** The task's label of the part ("a)"); null for steps without one. */
  part: string | null;
  lines: JudgedStep[];
};

/**
 * The feedback ordered by the task's parts: steps of one part together under
 * its label, in the order the parts come. Lines that are no step of the task
 * (a Prerequisite used right) are left out.
 */
export function feedbackByPart(
  parts: ReadonlyArray<string | null | undefined>,
  lines: readonly JudgedStep[],
): PartFeedback[] {
  const groups: PartFeedback[] = [];
  const ordered = lines
    .filter((line) => line.step !== null)
    .toSorted((a, b) => a.step! - b.step!);
  for (const line of ordered) {
    const part = parts[line.step!] ?? null;
    const group =
      part === null ? undefined : groups.find((g) => g.part === part);
    if (group) group.lines.push(line);
    else groups.push({ part, lines: [line] });
  }
  return groups;
}

/** Said where the AI could not confirm its own solution; no technical reason. */
export const UNSURE_MESSAGE =
  "The AI couldn't confirm its own solution here, so this doesn't count in your plan.";
