import { describe, expect, test } from "vitest";
import {
  kcVerdicts,
  liftWhenFinalRight,
  needsCorrection,
  type JudgedStep,
  type StepJudgement,
} from "./verdicts";

const steps = [
  { kcId: "a", shows: "Sets up the equation." },
  { kcId: "a", shows: "Solves it." },
  { kcId: "b", shows: "Interprets the result." },
];

const judged = (...judgements: StepJudgement[]): JudgedStep[] =>
  judgements.map((judgement, step) => ({
    step,
    kcId: steps[step]!.kcId,
    judgement,
    reason: `reason ${step + 1}`,
  }));

const verdicts = (input: Partial<Parameters<typeof kcVerdicts>[0]> = {}) =>
  kcVerdicts({
    kcIds: ["a", "b"],
    steps,
    first: null,
    corrected: null,
    givenAway: new Set(),
    ...input,
  }).map(({ kcId, verdict, mistake }) => [kcId, verdict, mistake]);

describe("kcVerdicts", () => {
  test("each KC gets the worst of its steps, with the reason of a named one", () => {
    expect(verdicts({ first: judged("right", "slip", "right") })).toEqual([
      ["a", "slip", "reason 2"],
      ["b", "right", null],
    ]);
    expect(verdicts({ first: judged("wrong", "open", "open") })).toEqual([
      ["a", "wrong", "reason 1"],
      ["b", "open", null],
    ]);
  });

  test("right only after the correction is With help; not corrected stays wrong", () => {
    expect(
      verdicts({
        first: judged("wrong", "right", "wrong"),
        corrected: judged("right", "right", "wrong"),
      }),
    ).toEqual([
      ["a", "with_help", "reason 1"],
      ["b", "wrong", "reason 3"],
    ]);
  });

  test("a hint or a step given away makes right With help; untouched, it is With help too", () => {
    expect(
      verdicts({
        first: judged("right", "right", "right"),
        givenAway: new Set([2]),
      }),
    ).toEqual([
      ["a", "right", null],
      ["b", "with_help", "reason 3"],
    ]);
    expect(verdicts({ givenAway: new Set([0, 1, 2]) })).toEqual([
      ["a", "with_help", null],
      ["b", "with_help", null],
    ]);
    expect(verdicts()).toEqual([
      ["a", "open", null],
      ["b", "open", null],
    ]);
  });

  test("a Prerequisite used correctly counts as right, unless the task tests it", () => {
    const used = (kcId: string): JudgedStep => ({
      step: null,
      kcId,
      judgement: "right",
      reason: "",
    });
    expect(
      verdicts({
        first: [...judged("right", "right", "wrong"), used("p"), used("b")],
      }),
    ).toEqual([
      ["a", "right", null],
      ["b", "wrong", "reason 3"],
      ["p", "right", null],
    ]);
  });
});

describe("liftWhenFinalRight and needsCorrection", () => {
  test("with every final answer right, no step is wrong", () => {
    const first = judged("wrong", "right", "open");
    expect(liftWhenFinalRight(first, false)).toEqual(first);
    expect(
      liftWhenFinalRight(first, true).map((line) => line.judgement),
    ).toEqual(["slip", "right", "open"]);
  });

  test("a wrong, open or missing step can be corrected", () => {
    expect(needsCorrection(steps, judged("right", "slip", "right"))).toBe(
      false,
    );
    expect(needsCorrection(steps, judged("right", "slip", "open"))).toBe(true);
    expect(needsCorrection(steps, judged("right", "slip"))).toBe(true);
  });
});
