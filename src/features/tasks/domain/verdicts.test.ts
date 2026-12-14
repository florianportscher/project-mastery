import { describe, expect, test } from "vitest";
import {
  judgementOf,
  kcVerdicts,
  liftWhenFinalRight,
  needsCorrection,
  type Flaw,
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

describe("judgementOf", () => {
  const flaw = (kind: Flaw["kind"]): Flaw => ({ kind, what: kind });

  test("each row of the table, and the worst kind of several flaws", () => {
    expect(judgementOf([])).toBe("right");
    expect(judgementOf([flaw("small"), flaw("small")])).toBe("slip");
    expect(judgementOf([flaw("small"), flaw("wrong")])).toBe("wrong");
    expect(judgementOf([flaw("small"), flaw("missing")])).toBe("open");
    expect(judgementOf([flaw("missing"), flaw("wrong")])).toBe("wrong");
  });

  // Flaws as a fair examiner lists them: the four cases from the test of
  // #634, one essay and one proof. Only the technical term is a slip.
  test.each<[string, Flaw[], StepJudgement]>([
    [
      "an area below the axis counted as positive",
      [{ kind: "wrong", what: "The negative area is added, not subtracted." }],
      "wrong",
    ],
    [
      "the asked free-body diagrams left out",
      [{ kind: "missing", what: "No free-body diagram." }],
      "open",
    ],
    [
      "friction drawn in the direction of motion",
      [{ kind: "wrong", what: "Friction points along the motion." }],
      "wrong",
    ],
    [
      "the technical term not named",
      [{ kind: "small", what: "Says 'stays the same', not 'invariant'." }],
      "slip",
    ],
    [
      "an essay without the asked counterargument",
      [
        { kind: "small", what: "A date off by one year." },
        { kind: "missing", what: "No counterargument." },
      ],
      "open",
    ],
    [
      "a proof by induction without its base case",
      [{ kind: "wrong", what: "The base case is never shown." }],
      "wrong",
    ],
  ])("%s", (_, flaws, judgement) => {
    expect(judgementOf(flaws)).toBe(judgement);
  });

  test("a missing part keeps its KC open, and stays open with every final answer right", () => {
    const lines: JudgedStep[] = [
      { step: 0, kcId: "a", judgement: "right", reason: "" },
      {
        step: 1,
        kcId: "a",
        judgement: judgementOf([flaw("missing")]),
        reason: "",
      },
      {
        step: 2,
        kcId: "b",
        judgement: judgementOf([flaw("wrong")]),
        reason: "",
      },
    ];
    expect(verdicts({ first: liftWhenFinalRight(lines, true) })).toEqual([
      ["a", "open", null],
      ["b", "slip", null],
    ]);
  });
});

describe("an unsure task", () => {
  test("every KC is open, right ones and used Prerequisites too", () => {
    expect(
      verdicts({
        first: [
          ...judged("right", "right", "wrong"),
          { step: null, kcId: "p", judgement: "right", reason: "" },
        ],
        unsure: true,
      }),
    ).toEqual([
      ["a", "open", null],
      ["b", "open", null],
      ["p", "open", null],
    ]);
  });
});
