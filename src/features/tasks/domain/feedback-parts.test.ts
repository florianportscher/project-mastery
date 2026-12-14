import { expect, test } from "vitest";
import { feedbackByPart } from "./feedback-parts";
import type { JudgedStep } from "./verdicts";

const line = (step: number | null, judgement: JudgedStep["judgement"]) => ({
  step,
  kcId: "k",
  judgement,
  reason: "",
});

test("steps of one part come together under its label, in the task's order", () => {
  const groups = feedbackByPart(
    ["a)", "b)", "a)"],
    [line(2, "right"), line(0, "wrong"), line(1, "open"), line(null, "right")],
  );
  expect(groups.map((g) => [g.part, g.lines.map((l) => l.step)])).toEqual([
    ["a)", [0, 2]],
    ["b)", [1]],
  ]);
});

test("steps without a part stay a plain list", () => {
  const groups = feedbackByPart(
    [null, null],
    [line(0, "right"), line(1, "slip")],
  );
  expect(groups.map((g) => g.part)).toEqual([null, null]);
});
