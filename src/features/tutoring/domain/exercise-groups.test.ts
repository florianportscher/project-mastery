import { expect, test } from "vitest";
import type { CourseMap, Part, Question } from "./course-map";
import {
  exercisePortions,
  exercisesOf,
  gradesOf,
  gradeText,
  groupNames,
  withDecisions,
  withGrades,
} from "./exercise-groups";

const place = (from: number) => ({
  document: "D1",
  from,
  to: from,
  pageFrom: from,
  pageTo: from,
});
const part = (id: string, kind: Part["kind"]): Part => ({
  id,
  title: `Title ${id}`,
  kind,
  place: place(1),
  aside: [],
  printed: "",
  plan: "",
  gone: false,
  copies: [],
  repeats: null,
  calls: {},
});
const question = (id: string, inPart: string, over = {}): Question => ({
  id,
  part: inPart,
  label: `Task ${id.slice(1)}`,
  asks: `asks ${id}`,
  points: null,
  place: place(Number(id.slice(1))),
  topic: "t1",
  announced: null,
  solutions: [],
  ...over,
});
const mapOf = (questions: Question[], groups?: CourseMap["groups"]) => ({
  documents: [],
  parts: [part("P1", "teaching"), part("P2", "exercises"), part("P3", "exam")],
  topics: [],
  questions,
  announced: [],
  calls: {},
  ...(groups && { groups }),
});
const grade = (
  id: string,
  group: string,
  weight: "full" | "little" | "none",
) => ({
  questions: [id],
  group,
  weight,
});

test("a call gets whole tasks, and some of the exams to compare with", () => {
  const map = mapOf([
    question("q1", "P1", { label: "Task 1 (a)" }),
    question("q2", "P1", { label: "Task 1 (b)", place: place(1) }),
    question("q3", "P2"),
    ...Array.from({ length: 150 }, (_, index) =>
      question(`q${index + 10}`, "P3", { points: 2 }),
    ),
  ]);
  const exams = map.questions.filter((each) => each.part === "P3");
  const text = gradeText(["Sheets"], exercisesOf(map), exams);
  expect(text).toContain("GROUPS SO FAR\nA. Sheets");
  expect(text).toContain("Title P1 (lecture)\n1. Task 1: asks q1; asks q2");
  expect(text).toContain("Title P2 (exercise sheet)\n2. Task 3: asks q3");
  expect(text.match(/^- .* \(2 points\)$/gm)).toHaveLength(50);
});

test("no call gets more than a portion, and each gets some of everywhere", () => {
  const all = exercisesOf(
    mapOf(
      Array.from({ length: 250 }, (_, index) =>
        question(`q${index + 1}`, index < 125 ? "P1" : "P2"),
      ),
    ),
  );
  const portions = exercisePortions(all);
  expect(portions.map(({ length }) => length)).toEqual([84, 83, 83]);
  for (const portion of portions) {
    expect(new Set(portion.map((each) => each.part.id)).size).toBe(2);
  }
  expect(new Set(portions.flat()).size).toBe(250);
  expect(exercisePortions([])).toEqual([]);
});

test("an answer uses the groups so far and adds its own by letter", () => {
  const all = exercisesOf(
    mapOf([question("q1", "P1"), question("q2", "P1"), question("q3", "P2")]),
  );
  const grades = gradesOf(
    {
      groups: [
        // One that is there already keeps its name.
        { group: "A", name: "Something else" },
        { group: "B", name: "Quick checks" },
      ],
      graded: [
        { exercise: 1, group: "b", minutes: 1, counts: "little" },
        { exercise: 3, group: "A", minutes: 9, counts: "full" },
        // Neither the group nor the exercise is there.
        { exercise: 2, group: "F", minutes: 1, counts: "full" },
        { exercise: 9, group: "A", minutes: 1, counts: "full" },
      ],
    },
    ["Sheets"],
    all,
  );
  expect(grades).toEqual([
    grade("q1", "Quick checks", "little"),
    grade("q3", "Sheets", "full"),
  ]);
  expect(groupNames(["Sheets"], grades)).toEqual(["Sheets", "Quick checks"]);
});

test("a group is suggested what most of its exercises count, and keeps it", () => {
  const first = withGrades(
    mapOf([question("q1", "P1"), question("q2", "P1"), question("q3", "P1")]),
    [
      grade("q1", "Checks", "little"),
      grade("q2", "Checks", "little"),
      grade("q3", "checks", "full"),
    ],
    ["c1"],
  );
  expect(first.groups).toEqual([
    { id: "G1", name: "Checks", weight: "little" },
  ]);
  expect(first.questions.map(({ group, weight }) => [group, weight])).toEqual([
    ["G1", undefined],
    ["G1", undefined],
    ["G1", "full"],
  ]);

  // Later ones join it and change nothing about it.
  const more = ["q4", "q5", "q6"];
  const later = withGrades(
    {
      ...first,
      questions: [...first.questions, ...more.map((id) => question(id, "P2"))],
    },
    [...more.map((id) => grade(id, "Checks", "full"))],
    ["c2"],
  );
  expect(later.groups).toEqual(first.groups);
  expect(later.questions.at(-1)).toMatchObject({ group: "G1", weight: "full" });

  // Only when all are graded again is it suggested anew, under the same id.
  const again = withGrades(
    first,
    ["q1", "q2", "q3"].map((id) => grade(id, "Checks", "full")),
    ["c3"],
  );
  expect(again.groups).toEqual([{ id: "G1", name: "Checks", weight: "full" }]);
  expect(again.questions[2]!.weight).toBeUndefined();
  expect(withGrades(first, [], [])).toBe(first);
});

test("the Student has the last word about a group in which nothing is to solve", () => {
  const map = mapOf(
    [question("q1", "P1", { group: "G1" })],
    [{ id: "G1", name: "Discussions", weight: "none" }],
  );
  const weight = (groupWeights = {}) =>
    withDecisions(map, { groupWeights }).questions[0]!.weight;
  expect(weight()).toBeUndefined();
  expect(weight({ G1: "little" })).toBe("little");
});
