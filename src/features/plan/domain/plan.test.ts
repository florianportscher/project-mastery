import { expect, test } from "vitest";
import { buildPlan } from "@/features/plan/domain/plan";
import type {
  PlanExercise,
  PlanInput,
  PlanKc,
} from "@/features/plan/domain/priority";

const kc = (id: string, extra: Partial<PlanKc> = {}): PlanKc => ({
  id,
  name: id.toUpperCase(),
  materialIds: ["m1"],
  topicIds: [],
  ...extra,
});
const exercise = (
  kcIds: string[],
  oldExam: boolean,
  materialId: string | null = "m1",
): PlanExercise => ({ kcIds, oldExam, materialId });
const input = (extra: Partial<PlanInput>): PlanInput => ({
  kcs: [],
  prerequisites: [],
  exercises: [],
  examScopes: [],
  excludedMaterialIds: [],
  similarity: null,
  goalShare: null,
  goal: null,
  ...extra,
});
const rows = (extra: Partial<PlanInput>) =>
  buildPlan(input(extra)).entries.map((e) => [e.kcId, e.priority, e.reason]);

test("one old exam task is Priority 2, two are 3, none is 1", () => {
  expect(
    rows({
      kcs: [kc("a"), kc("b"), kc("c")],
      exercises: [
        exercise(["a"], true),
        exercise(["b"], true),
        exercise(["b"], true),
      ],
    }),
  ).toEqual([
    ["b", 3, "In 2 old exam tasks"],
    ["a", 2, "In 1 old exam task"],
    ["c", 1, "In no old exam"],
  ]);
});

test("two other Exercises give Priority 2, unless the exam is almost the same", () => {
  const base = {
    kcs: [kc("a"), kc("old")],
    exercises: [
      exercise(["a"], false),
      exercise(["a"], false),
      exercise(["old"], true),
    ],
  };
  expect(rows(base).map((r) => [r[0], r[1]])).toEqual([
    ["old", 2],
    ["a", 2],
  ]);
  expect(
    rows({ ...base, similarity: "same" }).map((r) => [r[0], r[1]]),
  ).toEqual([
    ["old", 2],
    ["a", 1],
  ]);
});

test("without old exams, similarity 'same' changes nothing", () => {
  expect(
    rows({
      kcs: [kc("a")],
      exercises: [exercise(["a"], false), exercise(["a"], false)],
      similarity: "same",
    }).map((r) => r[1]),
  ).toEqual([2]);
});

test("a rough guide counts old exam tasks like all others", () => {
  expect(
    rows({
      kcs: [kc("a"), kc("b")],
      exercises: [
        exercise(["a"], true),
        exercise(["a"], true),
        exercise(["b"], false),
      ],
      similarity: "rough",
    }).map((r) => [r[0], r[1], r[2]]),
  ).toEqual([
    ["a", 2, "In 2 old exam tasks"],
    ["b", 1, "In no old exam"],
  ]);
});

test("a stressed Topic gives Priority 3", () => {
  expect(
    rows({
      kcs: [kc("a", { topicIds: ["t1"] })],
      examScopes: [{ topicId: "t1", scope: "emphasized" }],
    }),
  ).toEqual([["a", 3, "The exam stresses it"]]);
});

test("a Prerequisite is raised and comes first, naming who needs it", () => {
  expect(
    rows({
      kcs: [kc("a"), kc("b"), kc("c")],
      prerequisites: [{ from: "a", to: "c" }],
      exercises: [exercise(["c"], true), exercise(["c"], true)],
    }),
  ).toEqual([
    ["a", 3, "Needed for C"],
    ["c", 3, "In 2 old exam tasks"],
    ["b", 1, "In no old exam"],
  ]);
});

test("a chain of Prerequisites comes in order even when a later one ranks higher", () => {
  const plan = buildPlan(
    input({
      kcs: [kc("a"), kc("b"), kc("c")],
      prerequisites: [
        { from: "a", to: "b" },
        { from: "b", to: "c" },
      ],
      exercises: [exercise(["c"], true), exercise(["c"], true)],
    }),
  );
  expect(plan.entries.map((e) => e.kcId)).toEqual(["a", "b", "c"]);
  expect(plan.entries.map((e) => e.priority)).toEqual([3, 3, 3]);
});

test("among equals, more old exam tasks, then more others, then map order", () => {
  expect(
    buildPlan(
      input({
        kcs: [kc("a"), kc("b"), kc("c"), kc("d")],
        exercises: [
          exercise(["c"], false),
          exercise(["c"], false),
          exercise(["d"], false),
          exercise(["d"], false),
          exercise(["d"], false),
        ],
      }),
    ).entries.map((e) => e.kcId),
  ).toEqual(["d", "c", "a", "b"]);
});

test("left out KCs stay out, also when another one needs them", () => {
  const plan = buildPlan(
    input({
      kcs: [
        kc("a", { materialIds: ["skip"] }),
        kc("b"),
        kc("c", { topicIds: ["t1"] }),
      ],
      prerequisites: [{ from: "a", to: "b" }],
      exercises: [exercise(["b"], true), exercise(["b"], true)],
      examScopes: [{ topicId: "t1", scope: "excluded" }],
      excludedMaterialIds: ["skip"],
    }),
  );
  expect(plan.entries.map((e) => e.kcId)).toEqual(["b"]);
  expect(plan.leftOut.map((e) => e.kcId)).toEqual(["a", "c"]);
});

test("Exercises of excluded Materials don't count", () => {
  expect(
    rows({
      kcs: [kc("a")],
      exercises: [exercise(["a"], true, "skip"), exercise(["a"], true, "skip")],
      excludedMaterialIds: ["skip"],
    }),
  ).toEqual([["a", 1, "In no old exam"]]);
});

test("a KC taught by an excluded and another Material stays in", () => {
  expect(
    buildPlan(
      input({
        kcs: [kc("a", { materialIds: ["skip", "m1"] })],
        excludedMaterialIds: ["skip"],
      }),
    ).entries,
  ).toHaveLength(1);
});

test("counts what is learned", () => {
  const plan = buildPlan(
    input({ kcs: [kc("a"), kc("b")], learned: new Set(["a"]) }),
  );
  expect([plan.learned, plan.total]).toEqual([1, 2]);
});

const tenKcs = Array.from({ length: 10 }, (_, i) => kc(`k${i}`));

test("the goal's line lies after the share of the KCs old exams test and their Prerequisites", () => {
  const exercises = [0, 1, 2, 3].map((i) => exercise([`k${i}`], true));
  const plan = (goalShare: number | null) =>
    buildPlan(input({ kcs: tenKcs, exercises, goalShare })).goalLine;
  expect(plan(50)).toEqual({ after: 2, share: 50, guessed: false });
  expect(plan(40)).toEqual({ after: 2, share: 40, guessed: false });
  expect(plan(100)).toEqual({ after: 4, share: 100, guessed: false });
  expect(plan(null)).toEqual({ after: 3, share: 70, guessed: true });
});

test("without old exams the line counts all KCs, with the share from the goal", () => {
  const line = (goal: PlanInput["goal"]) =>
    buildPlan(input({ kcs: tenKcs, goal })).goalLine;
  expect(line("pass")?.after).toBe(7);
  expect(line("good_grade")?.after).toBe(9);
  expect(line("master_everything")).toEqual({
    after: 10,
    share: 100,
    guessed: true,
  });
});

test("an empty plan has no line", () => {
  expect(buildPlan(input({})).goalLine).toBeNull();
});

test("the plan says what its Priorities were counted from", () => {
  const counted = (extra: Partial<PlanInput>) =>
    buildPlan(input({ kcs: [kc("a")], ...extra })).counted;
  const old = [exercise(["a"], true)];
  expect(counted({})).toBe("exercises");
  expect(counted({ exercises: old })).toBe("old-exams");
  expect(counted({ exercises: old, similarity: "same" })).toBe(
    "old-exams-only",
  );
  expect(counted({ exercises: old, similarity: "rough" })).toBe("exercises");
  expect(counted({ exercises: old, excludedMaterialIds: ["m1"] })).toBe(
    "exercises",
  );
});
