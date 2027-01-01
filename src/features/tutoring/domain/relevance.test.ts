import { expect, test } from "vitest";
import type { CourseMap, Part, Question, Weight } from "./course-map";
import { taskCount } from "./exercise-groups";
import { askedIn, relevantMap, setAsideParts } from "./relevance";

const at = (document: string, from: number, to = from) => ({
  document,
  from,
  to,
  pageFrom: from,
  pageTo: to,
});
const part = (
  id: string,
  kind: Part["kind"],
  over: Partial<Part> = {},
): Part => ({
  id,
  title: id,
  kind,
  place: at(id, 1, 9),
  aside: [],
  printed: "",
  plan: "",
  gone: false,
  copies: [],
  repeats: null,
  calls: {},
  ...over,
});
let count = 0;
const question = (
  inPart: string,
  label: string,
  from: number,
  solutions: Question["solutions"] = [],
): Question => ({
  id: `q${++count}`,
  part: inPart,
  label,
  asks: "",
  points: null,
  place: at(inPart, from),
  topic: "t1",
  announced: null,
  solutions,
});

/** A lecture with an exercise, two exams, a sheet, and their solutions. */
const map: CourseMap = {
  documents: [],
  parts: [
    part("P1", "teaching"),
    part("P2", "exam"),
    part("P3", "exam"),
    part("P4", "exercises"),
    part("P5", "solutions"),
    part("P6", "solutions"),
    part("P7", "exam", { repeats: "P3" }),
  ],
  topics: [],
  questions: [
    question("P1", "Self-test", 3),
    question("P2", "Problem 1 (a)", 1, [at("P5", 1)]),
    question("P2", "Problem 1 (b)", 1),
    question("P3", "Problem 1", 1, [at("P5", 2), at("P6", 1)]),
    question("P4", "Exercise 1 (a)", 1),
    question("P4", "Exercise 1 (b)", 1),
    // It stands in the same passage.
    question("P4", "Exercise 2", 1),
    question("P7", "Problem 1", 1),
  ],
  announced: [],
  calls: {},
};
const ids = (parts: Part[]) => parts.map(({ id }) => id);

test("an exam counts once and an exercise as a whole task", () => {
  expect(askedIn(map, () => true)).toEqual({
    exams: 2,
    ofExams: 2,
    exercises: 3,
    small: 0,
  });
  expect(askedIn(map, () => false)).toEqual({
    exams: 0,
    ofExams: 2,
    exercises: 0,
    small: 0,
  });
  const labels = (...all: string[]) =>
    taskCount(all.map((label) => question("P4", label, 1)));
  expect(labels("Task A i", "Task A ii")).toBe(1);
  expect(labels("2a", "2b", "3a")).toBe(2);
  expect(labels("Exercise 3.1 (a)", "Exercise 3.1 (b)", "Exercise 3.2")).toBe(
    2,
  );
  // Here the number is that of a question.
  expect(
    labels("Now you: a round by hand 1.", "Now you: a round by hand 2."),
  ).toBe(1);
  expect(labels("Übung Nr. 3 a)", "Übung Nr. 4")).toBe(2);
  expect(
    labels("Quick check: Which one? 1.", "Quick check: Which one? 2."),
  ).toBe(1);
  for (const two of [
    ["Exercise #1", "Exercise #2"],
    ["Task (1)", "Task (2)"],
    ["Check your knowledge 1", "Check your knowledge 2"],
    ["Multiple choice question 1", "Multiple choice question 2"],
    ["Task: 1", "Task: 2"],
  ]) {
    expect(labels(...two)).toBe(2);
  }
  expect(labels("Task (1) a", "Task 1 b")).toBe(1);
});

test("an exercise counts as its group does, and nothing to solve counts nowhere", () => {
  const graded: CourseMap = {
    ...map,
    groups: [{ id: "G1", name: "Quick checks", weight: "little" }],
    questions: [
      { ...question("P1", "Check", 1), group: "G1" },
      { ...question("P1", "By hand", 2), group: "G1", weight: "full" },
      { ...question("P1", "Ideas", 3), group: "G1", weight: "none" },
      question("P4", "Not graded", 1),
    ],
  };
  const count = (groupWeights: Record<string, Weight>) => {
    const relevant = relevantMap(graded, {
      notRelevant: [],
      groupWeights,
      wholeGroups: [],
    });
    const { exercises, small } = askedIn(relevant, () => true);
    return [exercises, small];
  };
  expect(count({})).toEqual([2, 1]);
  // Also the one that counted fully, when the Student says what was suggested.
  expect(count({ G1: "little" })).toEqual([1, 2]);
  // The Student decides about all of them, but ideas become no task.
  expect(count({ G1: "full" })).toEqual([3, 0]);
  expect(count({ G1: "none" })).toEqual([1, 0]);
});

test("what isn't relevant counts nowhere, nor does the same exam once more", () => {
  const relevant = relevantMap(map, {
    notRelevant: ["P3", "P4"],
    groupWeights: {},
    wholeGroups: [],
  });
  expect(askedIn(relevant, () => true)).toEqual({
    exams: 1,
    ofExams: 1,
    exercises: 1,
    small: 0,
  });
  expect(relevantMap(map, null)).toBe(map);
});

test("solutions are set aside only when they solve nothing relevant", () => {
  expect(ids(setAsideParts(map, { notRelevant: ["P3"] }))).toEqual([
    "P3",
    "P6",
    "P7",
  ]);
  expect(ids(setAsideParts(map, { notRelevant: ["P2", "P3"] }))).toContain(
    "P5",
  );
  expect(setAsideParts(map, { notRelevant: [] })).toEqual([]);
});

test("a sheet whose new version is a lecture is taught from again", () => {
  const changed = {
    ...map,
    parts: map.parts.map((each) =>
      each.id === "P4" ? { ...each, kind: "teaching" as const } : each,
    ),
  };
  expect(setAsideParts(changed, { notRelevant: ["P4"] })).toEqual([]);
});
