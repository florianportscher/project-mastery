import { describe, expect, it } from "vitest";
import { kcPriorities, type KcPriority, type PriorityInput } from "./priority";

const kc = (
  id: string,
  topicId: string | null = null,
  sources = [`c-${id}`],
) => ({
  id,
  // Every Topic sits in the top-level Topic "top".
  topics: topicId === null ? [] : [topicId, "top"],
  sources,
  name: `KC ${id}`,
  prerequisites: [] as string[],
});

function input(overrides: Partial<PriorityInput> = {}): PriorityInput {
  return {
    kcs: [kc("a", "t1"), kc("b", "t1"), kc("c", "t2")],
    exercises: [],
    chunkMaterials: {
      "c-a": "notes",
      "c-b": "notes",
      "c-c": "slides",
      q1: "exam",
      q2: "sheet",
      q3: "sheet",
    },
    materials: {
      notes: { name: "Notes" },
      slides: { name: "Slides" },
      sheet: { name: "Sheet" },
      exam: { name: "Exam 2024" },
    },
    excludedMaterialIds: [],
    examScopes: [],
    ...overrides,
  };
}

const run = (overrides: Partial<PriorityInput> = {}) =>
  kcPriorities(input(overrides)) as Record<"a" | "b" | "c", KcPriority>;

const values = (result: Record<string, KcPriority>) =>
  Object.values(result).map((priority) => priority.value);

describe("kcPriorities", () => {
  it("gives every KC 0.25 without old exams, Exercises or exam scopes", () => {
    expect(values(run())).toEqual([0.25, 0.25, 0.25]);
  });

  it("weighs old-exam and all Exercises as shares of the Course's most", () => {
    const result = run({
      exercises: [
        { kcs: ["a", "a"], oldExam: true },
        { kcs: ["a", "b"] },
        { kcs: ["b"] },
      ],
    });
    expect(result.a.value).toBe(0.25 + 0.5 + 0.25);
    expect(result.b.value).toBe(0.25 + 0.25);
    expect(result.c.value).toBe(0.25);
    expect(result.a.reasons).toEqual([
      "Tested in 1 old-exam Exercise",
      "Tested in 2 Exercises",
    ]);
    expect([result.a.level, result.b.level, result.c.level]).toEqual([
      "high",
      "medium",
      "low",
    ]);
  });

  it("lets a Topic take its own exam scope, else the nearest one up its ancestors", () => {
    const result = run({
      examScopes: [
        { topicId: "top", scope: "excluded", words: "No chapter 1" },
        { topicId: "t1", scope: "emphasized", words: "Bases come up a lot" },
      ],
    });
    expect(result.a.value).toBe(0.5);
    expect(result.a.reasons).toEqual([
      "Emphasized in the Brief: Bases come up a lot",
    ]);
    expect(result.c).toMatchObject({
      value: 0,
      level: "excluded",
      reasons: ["Excluded in the Brief: No chapter 1"],
    });
  });

  it("excludes a KC whose every source is in an excluded Material", () => {
    const result = run({
      kcs: [kc("a", null, ["c-a", "c-c"]), kc("c")],
      excludedMaterialIds: ["notes", "slides"],
      examScopes: [{ topicId: "top", scope: "emphasized", words: "All of it" }],
    });
    expect(result.a).toMatchObject({
      value: 0,
      level: "excluded",
      reasons: ["Excluded: you skip Notes, Slides"],
    });
    expect(result.c.value).toBe(0);
  });

  it("lifts a KC to the Priority of what builds on it, through a chain", () => {
    const result = run({
      kcs: [
        { ...kc("a"), prerequisites: [] },
        { ...kc("b"), prerequisites: ["a"] },
        { ...kc("c"), prerequisites: ["b"] },
      ],
      exercises: [{ kcs: ["c"], oldExam: true }],
    });
    expect(values(result)).toEqual([1, 1, 1]);
    expect(result.a.reasons).toEqual(["Needed for KC b"]);
    expect(result.b.reasons).toEqual(["Needed for KC c"]);
  });

  it("takes the ceilings over the KCs in scope only", () => {
    const result = run({
      excludedMaterialIds: ["notes"],
      chunkMaterials: { "c-a": "notes", "c-b": "slides", "c-c": "slides" },
      exercises: [
        ...Array.from({ length: 10 }, () => ({
          kcs: ["a"],
          oldExam: true,
        })),
        { kcs: ["b"], oldExam: true },
        { kcs: ["c"] },
      ],
    });
    expect(result.a.value).toBe(0);
    expect(result.b.value).toBe(1);
    expect(result.c.value).toBe(0.25 + 0.25);
  });

  it("keeps an excluded KC at 0 when something builds on it", () => {
    const result = run({
      kcs: [kc("a"), { ...kc("b"), prerequisites: ["a"] }],
      excludedMaterialIds: ["notes"],
      chunkMaterials: { "c-a": "notes", "c-b": "slides" },
    });
    expect(result.a).toMatchObject({ value: 0, level: "excluded" });
    expect(result.b.value).toBe(0.25);
  });

  it("lifts a KC through an excluded KC to what builds on that", () => {
    const result = run({
      kcs: [
        kc("a"),
        { ...kc("b"), prerequisites: ["a"] },
        { ...kc("c"), prerequisites: ["b"] },
      ],
      exercises: [{ kcs: ["c"], oldExam: true }],
      excludedMaterialIds: ["notes"],
      chunkMaterials: { "c-a": "slides", "c-b": "notes", "c-c": "slides" },
    });
    expect(result.b.value).toBe(0);
    expect(result.a).toMatchObject({
      value: 1,
      reasons: ["Needed for KC c"],
    });
  });

  it("keeps a KC with one source outside the excluded Materials", () => {
    const result = run({
      kcs: [kc("a", null, ["c-a", "c-c"])],
      excludedMaterialIds: ["notes"],
    });
    expect(result.a).toMatchObject({ value: 0.25, level: "high" });
  });
});
