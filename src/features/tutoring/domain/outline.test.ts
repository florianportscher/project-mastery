import { expect, test } from "vitest";
import {
  mapParts,
  numberedOutline,
  oldExams,
  portionsOf,
  questionsOf,
  taskGroups,
  topicLimit,
  unplacedIds,
  type ListedPortion,
} from "./outline";

const documents = [
  { id: "D1", materialId: "m1", name: "Script" },
  { id: "D2", materialId: "m2", name: "Exam 2025" },
];
type Listed = ListedPortion["entries"][number];
const section = (
  title: string,
  pageFrom: number,
  pageTo = pageFrom,
): Listed => ({
  type: "section",
  title,
  pageFrom,
  pageTo,
  kind: "lecture",
  about: "- idea",
  uses: "",
  assumes: "",
  points: null,
  parts: [],
});
const task = (title: string, page: number, over: Partial<Listed>): Listed => ({
  ...section(title, page),
  type: "task",
  kind: "exercise",
  ...over,
});
const portion = (pageFrom: number, pageTo: number, document = "D1") => ({
  document,
  pageFrom,
  pageTo,
});

test("portions hold twenty pages and skip those without text", () => {
  expect(portionsOf("D1", [1, 1, 3, 20, 21, 45])).toEqual([
    portion(1, 20),
    portion(21, 21),
    portion(45, 45),
  ]);
});

test("portions follow the pages, whatever order the database gives them in", () => {
  expect(portionsOf("D1", [45, 20, 3, 21, 1])).toEqual([
    portion(1, 20),
    portion(21, 21),
    portion(45, 45),
  ]);
});

test("a section over the border of two portions is one, equal titles far apart are two", () => {
  const { entries } = numberedOutline(documents, [
    {
      portion: portion(1, 20),
      list: {
        entries: [section("Examples", 4), section("2.1 Limits", 18, 20)],
        facts: ["90 minutes"],
      },
    },
    {
      portion: portion(21, 40),
      list: {
        entries: [section("2.1 limits", 21, 23), section("Examples", 30)],
        facts: [],
      },
    },
  ]);
  expect(
    entries.map(({ id, pageFrom, pageTo }) => [id, pageFrom, pageTo]),
  ).toEqual([
    ["S1", 4, 4],
    ["S2", 18, 23],
    ["S3", 30, 30],
  ]);
});

test("old exams are the documents with exam tasks, with their points", () => {
  const outline = numberedOutline(documents, [
    {
      portion: portion(1, 5),
      list: { entries: [task("Exercise 1", 5, { points: 3 })], facts: [] },
    },
    {
      portion: portion(1, 2, "D2"),
      list: {
        entries: [
          task("Problem 1", 1, { kind: "exam", points: 10 }),
          task("Problem 2", 2, { kind: "exam", points: null }),
        ],
        facts: ["No calculator"],
      },
    },
  ]);
  expect(oldExams(outline)).toEqual([{ ...documents[1], points: 10 }]);
  expect(outline.facts).toEqual(["No calculator (Exam 2025)"]);
  expect(unplacedIds(outline, [{ sections: [], tasks: ["T2"] }])).toEqual([
    "T1",
    "T3",
  ]);
  // No section: one part, whose topics come from the tasks.
  expect(mapParts(outline)).toEqual([{ sections: [], most: 3 }]);
});

test("a task over the border of two portions keeps the questions of both", () => {
  const part = (label: string) => ({ label, points: 1, asks: label });
  const half = (page: number, ...labels: string[]) => ({
    entries: [task("Problem 1", page, { parts: labels.map(part) })],
    facts: ["90 minutes", " 90 Minutes"],
  });
  const { entries, facts } = numberedOutline(documents, [
    { portion: portion(1, 20), list: half(20, "(a)", "(b)") },
    { portion: portion(21, 40), list: half(21, "(b)", "(c)") },
  ]);
  expect(entries).toHaveLength(1);
  expect(questionsOf(entries[0]!).map(({ id, label }) => [id, label])).toEqual([
    ["T1.1", "(a)"],
    ["T1.2", "(b)"],
    ["T1.3", "(c)"],
  ]);
  // The same fact twice is one.
  expect(facts).toEqual(["90 minutes (Script)"]);
});

test("a question before the border stays one when the parts begin after it", () => {
  const { entries } = numberedOutline(documents, [
    {
      portion: portion(1, 20),
      list: {
        entries: [task("Problem 1", 20, { points: 8, about: "Explain" })],
        facts: [],
      },
    },
    {
      portion: portion(21, 40),
      list: {
        entries: [
          task("Problem 1", 21, {
            parts: [
              { label: "", points: 3, asks: "Compute" },
              { label: "", points: 1, asks: "Draw" },
            ],
          }),
        ],
        facts: [],
      },
    },
  ]);
  expect(
    questionsOf(entries[0]!).map(({ asks, points }) => [asks, points]),
  ).toEqual([
    ["Explain", 4],
    ["Compute", 3],
    ["Draw", 1],
  ]);
});

/** Sections of 1,000 characters, as many as each document is said to have. */
const outlineWith = (counts: Record<string, number>) =>
  numberedOutline(
    documents,
    Object.entries(counts).map(([document, count]) => ({
      portion: portion(1, 999, document),
      list: {
        entries: Array.from({ length: count }, (_, index) => ({
          ...section(`Section ${index}`, index + 1),
          about: "x".repeat(950),
        })),
        facts: [],
      },
    })),
  );

test("each lecture is one part, a long script several, and no section is lost", () => {
  const sizes = (counts: Record<string, number>) =>
    mapParts(outlineWith(counts)).map(({ sections }) => sections.length);
  expect(sizes({ D1: 20, D2: 30 })).toEqual([20, 30]);
  // A sheet too short for a part of its own goes with the next document.
  expect(sizes({ D1: 3, D2: 30 })).toEqual([33]);
  const script = mapParts(outlineWith({ D1: 100 }));
  expect(script.length).toBeGreaterThan(2);
  expect(script.flatMap(({ sections }) => sections)).toHaveLength(100);
});

test("a short course gets few topics, a long one no more than fit a semester", () => {
  expect(topicLimit(outlineWith({ D1: 10 }))).toBeLessThanOrEqual(12);
  const long = outlineWith({ D1: 300, D2: 100 });
  expect(topicLimit(long)).toBe(80);
  const most = mapParts(long).reduce((sum, part) => sum + part.most, 0);
  expect(most).toBeGreaterThan(75);
  expect(most).toBeLessThan(85);
});

test("tasks go to calls in groups, each task whole", () => {
  const { entries, ...rest } = outlineWith({ D1: 1 });
  const tasks = Array.from({ length: 5 }, (_, index) => ({
    ...entries[0]!,
    ...task("Problem", 1, { about: "x".repeat(5_000) }),
    id: `T${index + 1}`,
  }));
  expect(taskGroups({ ...rest, entries: [...entries, ...tasks] })).toEqual([
    ["T1", "T2"],
    ["T3", "T4"],
    ["T5"],
  ]);
});
