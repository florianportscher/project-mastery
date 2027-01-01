import { expect, test } from "vitest";
import type { CourseMap, Part, Question, Weight } from "./course-map";
import {
  exercisePortions,
  exercisesOf,
  gradesOf,
  gradingText,
  groupText,
  groupViews,
  isWithoutTasks,
  groupingText,
  groupNames,
  groupsOf,
  withDecisions,
  withGroups,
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
const grouped = (id: string, group: string) => ({ questions: [id], group });
const graded = (id: string, weight: Weight) => ({ questions: [id], weight });
const ideas = { id: "G1", name: "Discussions", weight: "none" as const };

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
  const text = gradingText(exercisesOf(map), exams);
  expect(text).toContain("Title P1 (lecture)\n1. Task 1: asks q1; asks q2");
  expect(text).toContain("Title P2 (exercise sheet)\n2. Task 3: asks q3");
  expect(text.match(/^- .* \(2 points\)$/gm)).toHaveLength(50);
  expect(gradingText(exercisesOf(map), [])).toContain("There is no old exam");

  // The Student reads the names, so nothing of an exam is sent for them.
  const forNames = groupingText(["Sheets"], exercisesOf(map));
  expect(forNames).toContain("GROUPS SO FAR\nA. Sheets");
  expect(forNames).toContain("2. Task 3: asks q3");
  expect(forNames).not.toMatch(/asks q[1-9]\d|exam/i);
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
  const map = mapOf([
    question("q1", "P1"),
    question("q2", "P1"),
    question("q3", "P2"),
  ]);
  const found = groupsOf(
    {
      groups: [
        // One that is there already keeps its name.
        { group: "A", name: "Something else" },
        { group: "B", name: "Quick checks" },
      ],
      sorted: [
        { exercise: 1, group: "b" },
        { exercise: 3, group: "A" },
        // Neither the group nor the exercise is there.
        { exercise: 2, group: "F" },
        { exercise: 9, group: "A" },
      ],
    },
    ["Sheets"],
    exercisesOf(map),
  );
  expect(found).toEqual([
    grouped("q1", "Quick checks"),
    grouped("q3", "Sheets"),
  ]);
  expect(groupNames(map, found)).toEqual(["Quick checks", "Sheets"]);
  expect(
    gradesOf(
      {
        graded: [
          { exercise: 2, minutes: 1, counts: "little" },
          { exercise: 2, minutes: 9, counts: "full" },
          { exercise: 9, minutes: 1, counts: "full" },
        ],
      },
      exercisesOf(map),
    ),
  ).toEqual([graded("q2", "little")]);
});

test("an exercise keeps its group, and only its worth is measured anew", () => {
  const first = withGroups(
    mapOf([question("q1", "P1"), question("q2", "P1"), question("q3", "P1")]),
    [grouped("q1", "Checks"), grouped("q2", "Checks"), grouped("q3", "checks")],
    [graded("q1", "little"), graded("q2", "little"), graded("q3", "full")],
  );
  expect(first.groups).toEqual([
    { id: "G1", name: "Checks", weight: "little" },
  ]);
  const inWords = (map: CourseMap) =>
    map.questions.map(({ group, weight }) => [group, weight]);
  expect(inWords(first)).toEqual([
    ["G1", "little"],
    ["G1", "little"],
    ["G1", "full"],
  ]);

  // Later ones may change what is suggested, but not what these count.
  const more = ["q4", "q5"];
  const later = withGroups(
    {
      ...first,
      questions: [...first.questions, ...more.map((id) => question(id, "P2"))],
    },
    // Not even an answer about a known one moves it.
    [grouped("q1", "Others"), ...more.map((id) => grouped(id, "Checks"))],
    more.map((id) => graded(id, "full")),
  );
  expect(later.groups![0]).toEqual({
    id: "G1",
    name: "Checks",
    weight: "full",
  });
  expect(inWords(later).slice(0, 3)).toEqual(inWords(first));

  const again = withGroups(first, [], [graded("q1", "none")]);
  expect(inWords(again)[0]).toEqual(["G1", "none"]);
  expect(withGroups(first, [], []).questions).toEqual(first.questions);
});

test("empty groups take no place, and what is one too many joins its neighbour", () => {
  const groups = Array.from({ length: 8 }, (_, index) => ({
    id: `G${index + 1}`,
    name: `Sort ${index + 1}`,
    weight: "little" as const,
  }));
  const old = groups.map(({ id }, index) =>
    question(`q${index + 1}`, "P1", { group: id, weight: "little" }),
  );
  const placed = (known: Question[]) => {
    const map = withGroups(
      mapOf([...known, question("q9", "P2"), question("q10", "P1")], groups),
      [grouped("q9", "Programs"), grouped("q10", "Programs")],
      [graded("q10", "full")],
    );
    const last = map.questions.at(-1)!;
    return [last.group, last.weight, map.groups!.length];
  };
  // All eight are in use, and q8 is the nearest in the same lecture.
  expect(placed(old)).toEqual(["G8", "full", 8]);
  expect(placed(old.slice(0, 7))).toEqual(["G9", "full", 9]);

  // One that is empty by now takes a place too when it is used again.
  const six = mapOf([...old.slice(0, 6), question("q9", "P2")], groups);
  const more = ["q10", "q11", "q12"].map((id) => question(id, "P2"));
  const again = withGroups(
    { ...six, questions: [...six.questions, ...more] },
    [
      grouped("q9", "Sort 7"),
      grouped("q10", "Sort 8"),
      grouped("q11", "Programs"),
      grouped("q12", "Programs"),
    ],
    [],
  );
  expect(new Set(again.questions.map(({ group }) => group)).size).toBe(8);
});

test("a decision is about the whole group, but nothing to solve becomes no task", () => {
  const ofGroup = (id: string, weight: Weight) =>
    question(id, "P1", { group: "G1", weight });
  const weights = (
    questions: Question[],
    decided?: Weight,
    wholeGroups: string[] = [],
  ) =>
    withDecisions(mapOf(questions, [ideas]), {
      wholeGroups,
      groupWeights: decided ? { G1: decided } : {},
    }).questions.map(({ weight }) => weight);
  const mixed = [ofGroup("q1", "none"), ofGroup("q2", "none")];
  const withOne = [...mixed, ofGroup("q3", "little")];
  expect(weights(withOne)).toEqual(["none", "none", "little"]);
  // Raised although "none" is what was suggested for it.
  expect(weights(withOne, "full")).toEqual(["none", "none", "full"]);
  // Also when the decision is the same as the suggestion.
  expect(weights(withOne, "none")).toEqual(["none", "none", "none"]);
  // The Student has the last word where the whole group is like that.
  expect(isWithoutTasks(mapOf(mixed, [ideas]), "G1")).toBe(true);
  expect(isWithoutTasks(mapOf(withOne, [ideas]), "G1")).toBe(false);
  expect(weights(mixed, "little", ["G1"])).toEqual(["little", "little"]);
  // It holds as it was made, whatever joins or leaves the group since.
  expect(weights(withOne, "little", ["G1"])).toEqual([
    "little",
    "little",
    "little",
  ]);
  expect(weights(mixed, "little")).toEqual(["none", "none"]);
});

test("a group that nobody measured is suggested nothing", () => {
  const map = withGroups(
    mapOf([question("q1", "P1"), question("q2", "P1")]),
    [grouped("q1", "Checks"), grouped("q2", "Checks")],
    [],
  );
  expect(map.groups).toEqual([{ id: "G1", name: "Checks" }]);
  expect(groupViews(map).map(groupText)).toEqual([
    "fully for now, not measured yet",
  ]);
  // What the Student decides about it needs no measure.
  expect(groupViews(map, { G1: "none" })[0]!.weight).toBe("none");
  expect(withGroups(map, [], [graded("q1", "little")]).groups![0]!.weight).toBe(
    "little",
  );
});
