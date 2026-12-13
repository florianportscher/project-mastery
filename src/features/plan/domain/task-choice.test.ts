import { describe, expect, it } from "vitest";
import { kcStates } from "./levels";
import { chooseTask, type TaskChoiceInput } from "./task-choice";

const input = (overrides: Partial<TaskChoiceInput>): TaskChoiceInput => ({
  kcIds: ["a", "b"],
  exercises: [
    { id: "x1", kcIds: ["a"] },
    { id: "x2", kcIds: ["a", "b"] },
    { id: "x3", kcIds: ["b", "c"] },
  ],
  used: new Set(),
  waiting: new Set(),
  taught: new Set(["a", "b"]),
  states: new Map(),
  priorities: new Map([
    ["a", 1],
    ["b", 3],
  ]),
  ...overrides,
});

describe("chooseTask", () => {
  it("takes the fitting Exercise with the most of the KCs", () => {
    expect(chooseTask(input({}))).toEqual({
      kind: "exercise",
      exerciseId: "x2",
    });
  });

  it("among equals takes the highest Priority", () => {
    const used = new Set(["x2"]);
    const states = kcStates([
      { kcId: "c", verdict: "with_help", day: "2026-12-01", disputed: false },
    ]);
    expect(chooseTask(input({ used, states }))).toEqual({
      kind: "exercise",
      exerciseId: "x3",
    });
  });

  it("skips Exercises used, waiting, or with a KC not yet taught", () => {
    expect(
      chooseTask(input({ used: new Set(["x2"]), waiting: new Set(["x1"]) })),
    ).toEqual({ kind: "new", modelExerciseId: "x2" });
  });

  it("asks for a new task without a model when no Exercise tests the KCs", () => {
    expect(chooseTask(input({ kcIds: ["z"] }))).toEqual({
      kind: "new",
      modelExerciseId: null,
    });
  });
});
