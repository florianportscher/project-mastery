/**
 * From the flaws of each step to one verdict per KC, in code.
 * The `feedback` call lists the flaws of each step; these functions decide
 * what counts.
 */

export type StepJudgement = "right" | "slip" | "wrong" | "open";

/**
 * A flaw the `feedback` call found in a step: `small` is a typo, a small
 * calculation error or a minor fact left out; `wrong` a wrong idea,
 * direction or sign, or a needed part of the calculation left out;
 * `missing` something the task asked for that isn't there, or a step the
 * answer doesn't reach.
 */
export type Flaw = { kind: "small" | "wrong" | "missing"; what: string };

/**
 * A step's judgement from its flaws: right without any, a slip with only
 * small ones, wrong with any wrong one, else open.
 */
export function judgementOf(flaws: readonly Flaw[]): StepJudgement {
  if (flaws.some((flaw) => flaw.kind === "wrong")) return "wrong";
  if (flaws.some((flaw) => flaw.kind === "missing")) return "open";
  return flaws.length > 0 ? "slip" : "right";
}

/**
 * A step of a task's solution: its KC, what an answer must show and the
 * task's own label of the part it belongs to (a), 1.); null for none, as on
 * steps stored before parts.
 */
export type TaskStep = { kcId: string; shows: string; part?: string | null };

/** A step as the calls and the solution fallback read it, led by its part. */
export const stepText = (step: TaskStep) =>
  step.part ? `${step.part} ${step.shows}` : step.shows;

/**
 * One line of a stored judgement: a step of the task by its index, or a
 * Prerequisite used correctly on the way (`step` null).
 */
export type JudgedStep = {
  step: number | null;
  kcId: string;
  judgement: StepJudgement;
  reason: string;
  /** What the judgement follows from; absent on judgements stored before. */
  flaws?: Flaw[];
};

type KcVerdict = "right" | "slip" | "with_help" | "wrong" | "open";

export type KcResult = {
  kcId: string;
  verdict: KcVerdict;
  mistake: string | null;
};

/** Worst first: a KC's verdict is the worst of its steps. */
const ORDER: KcVerdict[] = ["wrong", "open", "with_help", "slip", "right"];

const MISTAKE_LENGTH = 500;

/**
 * When code found every final answer right, the steps that lead to it can't
 * be wrong: a step the call judged wrong becomes a slip, named but counted
 * as right. An open step stays open: what is missing stays missing.
 */
export function liftWhenFinalRight(
  judgement: readonly JudgedStep[],
  finalRight: boolean,
): JudgedStep[] {
  if (!finalRight) return [...judgement];
  return judgement.map((line) =>
    line.step !== null && line.judgement === "wrong"
      ? { ...line, judgement: "slip" }
      : line,
  );
}

/** Whether the Student may correct the answer: a step is wrong or open. */
export function needsCorrection(
  steps: readonly TaskStep[],
  judgement: readonly JudgedStep[],
): boolean {
  return steps.some((_, i) => {
    const line = judgement.find((l) => l.step === i);
    return !line || line.judgement === "wrong" || line.judgement === "open";
  });
}

type StepOutcome = { verdict: KcVerdict; reason: string };

function stepOutcome(
  index: number,
  first: readonly JudgedStep[] | null,
  corrected: readonly JudgedStep[] | null,
  givenAway: ReadonlySet<number>,
): StepOutcome {
  const helped = givenAway.has(index);
  const last = corrected ?? first;
  if (!last) return { verdict: helped ? "with_help" : "open", reason: "" };
  const line = last.find((l) => l.step === index);
  const judgement = line?.judgement ?? "open";
  const reason = line?.reason ?? "";
  if (judgement === "wrong") return { verdict: "wrong", reason };
  if (judgement === "open") {
    return { verdict: helped ? "with_help" : "open", reason };
  }
  const before = first?.find((l) => l.step === index)?.judgement ?? "open";
  const onlyAfterCorrection =
    corrected !== null && (before === "wrong" || before === "open");
  return {
    verdict: helped || onlyAfterCorrection ? "with_help" : judgement,
    reason,
  };
}

type VerdictInput = {
  kcIds: readonly string[];
  steps: readonly TaskStep[];
  first: readonly JudgedStep[] | null;
  corrected: readonly JudgedStep[] | null;
  givenAway: ReadonlySet<number>;
};

/**
 * One verdict per KC of a task: the worst of its steps after the
 * correction. Right or slip only after a correction, after a hint for that
 * step or with the step given away is With help; a step not corrected stays
 * wrong, and a KC without a judged step is open. A Prerequisite the last
 * judgement found used correctly on the way is right, unless the task
 * tests it itself. `givenAway` holds the indexes of the steps help gave
 * away; without any judgement, the task was never handed in. When the AI
 * is unsure of the task's solution, every KC is open, right ones too: its
 * judgement can't raise a level.
 */
export function kcVerdicts(
  input: VerdictInput & { unsure?: boolean },
): KcResult[] {
  const results = judgedVerdicts(input);
  return input.unsure
    ? results.map((r): KcResult => ({
        kcId: r.kcId,
        verdict: "open",
        mistake: null,
      }))
    : results;
}

function judgedVerdicts(input: VerdictInput): KcResult[] {
  const { kcIds, steps, first, corrected, givenAway } = input;
  const outcomes = steps.map((step, i) => ({
    kcId: step.kcId,
    ...stepOutcome(i, first, corrected, givenAway),
  }));
  const own = kcIds.map((kcId): KcResult => {
    const worst = outcomes
      .filter((o) => o.kcId === kcId)
      .sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict))[0];
    if (!worst) return { kcId, verdict: "open", mistake: null };
    const named = worst.verdict !== "right" && worst.verdict !== "open";
    return {
      kcId,
      verdict: worst.verdict,
      mistake:
        named && worst.reason ? worst.reason.slice(0, MISTAKE_LENGTH) : null,
    };
  });
  const tested = new Set(kcIds);
  const used = (corrected ?? first ?? []).flatMap((line) =>
    line.step === null && line.judgement === "right" && !tested.has(line.kcId)
      ? [line.kcId]
      : [],
  );
  return [
    ...own,
    ...[...new Set(used)].map((kcId): KcResult => ({
      kcId,
      verdict: "right",
      mistake: null,
    })),
  ];
}
