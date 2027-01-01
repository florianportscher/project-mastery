import { describe, expect, test } from "vitest";
import { guideOf, outlineOf } from "./chapter-guide";

const plan = (kind: string, questions: string) =>
  `=== KIND ===
${kind}
=== PARTS ===
part: What is there?
scene: A rubber band
facts: It stretches.
And springs back.
open: how long it does so
later: lecture 2
show: none

part: What for?
facts: Bridges.
=== QUESTIONS TO EXPLAIN ALONG ===
${questions}`;

describe("the guide of a chapter", () => {
  test("has the questions without their marks, at most four", () => {
    expect(
      guideOf(
        plan("full", "1. A?\n- B?\n\nits | idea | C?\n4. idea | D?\nE?"),
        true,
      ).questions,
    ).toEqual(["A?", "B?", "C?", "D?"]);
  });

  test.each(["none", "Only one?", "", "A? | the answer\nB?", "the answer\nB?"])(
    "has none for %j",
    (said) => {
      expect(guideOf(plan("full", said), true).questions).toEqual([]);
    },
  );

  test("is an overview only where the topic may be one", () => {
    expect(guideOf(plan("`overview`", ""), true).isOverview).toBe(true);
    expect(guideOf(plan("overview", ""), false).isOverview).toBe(false);
    expect(guideOf(plan("full, no overview", ""), true).isOverview).toBe(false);
  });
});

test("the outline of an overview has everything but the facts", () => {
  expect(outlineOf(plan("overview", "A?\nB?"))).toBe(`=== KIND ===
overview
=== PARTS ===
part: What is there?
scene: A rubber band
open: how long it does so
later: lecture 2
show: none

part: What for?
=== QUESTIONS TO EXPLAIN ALONG ===
A?
B?`);
});
