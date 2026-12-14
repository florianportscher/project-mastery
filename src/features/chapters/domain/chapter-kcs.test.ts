import { describe, expect, test } from "vitest";
import {
  chapterKcs,
  knowledgeFrom,
  quickQuestionKcs,
  type ChapterKcsInput,
} from "./chapter-kcs";

// Plan order a…h. b shares a Topic with a, c an Exercise, d needs a, e and
// a both need z (taught), f and g share a Topic with a too, h is unrelated.
const input: ChapterKcsInput = {
  order: ["a", "b", "c", "h", "d", "e", "f", "g"],
  taught: new Set(["z"]),
  topics: [["a", "b", "f", "g"], ["h"]],
  exercises: [["a", "c"]],
  prerequisites: [
    { from: "a", to: "d" },
    { from: "z", to: "a" },
    { from: "z", to: "e" },
  ],
};

describe("chapterKcs", () => {
  test("nothing special: the first KC and up to three related ones, in plan order", () => {
    expect(chapterKcs(input, { kind: "nothing-special" })).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  test("knows part: up to six", () => {
    expect(chapterKcs(input, { kind: "part" })).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
      "f",
    ]);
  });

  test("a missing Prerequisite comes first, in a chapter of two", () => {
    const missing = { ...input, order: ["y", ...input.order] };
    expect(
      chapterKcs(
        { ...missing, taught: new Set(["z", "y"]) },
        { kind: "missing", prerequisites: ["x"] },
      ),
    ).toEqual(["a", "b"]);
    expect(
      chapterKcs(
        { ...input, order: ["a", "b", "x"] },
        { kind: "missing", prerequisites: ["x"] },
      ),
    ).toEqual(["x", "a"]);
  });

  test("can do: no chapter, only a task", () => {
    expect(chapterKcs(input, { kind: "can-do" })).toEqual([]);
  });

  test("KCs with a chapter are skipped, and nothing is left at the end", () => {
    const taught = new Set(["a", "b", "c", "d", "e", "f", "g"]);
    expect(chapterKcs({ ...input, taught }, { kind: "part" })).toEqual(["h"]);
    expect(
      chapterKcs(
        { ...input, taught: new Set(input.order) },
        { kind: "nothing-special" },
      ),
    ).toEqual([]);
  });
});

test("quick questions ask about the next KCs and the basics they build on", () => {
  expect(quickQuestionKcs(input)).toEqual({
    next: ["a", "b", "c", "d", "e", "f"],
    basics: ["z"],
  });
});

describe("knowledgeFrom", () => {
  const next = ["a", "b"];
  const asked = (right: boolean[], kcIds = ["a"]) =>
    knowledgeFrom({
      rating: null,
      next,
      answers: right.map((r) => ({ kcIds, right: r })),
    });

  test("the Student's own rating decides", () => {
    expect(knowledgeFrom({ rating: "new", answers: [], next })).toEqual({
      kind: "nothing-special",
    });
    expect(knowledgeFrom({ rating: "seen", answers: [], next }).kind).toBe(
      "part",
    );
    expect(knowledgeFrom({ rating: "can_do", answers: [], next }).kind).toBe(
      "can-do",
    );
  });

  test("answers about the next KCs: all, some or none right", () => {
    expect(asked([true, true]).kind).toBe("can-do");
    expect(asked([true, false]).kind).toBe("part");
    expect(asked([false, false]).kind).toBe("nothing-special");
    expect(asked([]).kind).toBe("nothing-special");
  });

  test("a wrong answer about a basic is a missing Prerequisite", () => {
    expect(asked([true, false], ["a", "z"])).toEqual({
      kind: "missing",
      prerequisites: ["z"],
    });
  });
});
