import { expect, test } from "vitest";
import {
  mapParts,
  numberedOutline,
  oldExams,
  portionsOf,
  unplacedEntries,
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
  parts: "",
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
  expect(unplacedEntries(outline, [{ sections: [], tasks: ["T2"] }])).toEqual([
    expect.objectContaining({ id: "T1" }),
    expect.objectContaining({ id: "T3" }),
  ]);
  // No section: one part, whose topics come from the tasks.
  expect(mapParts(outline)).toEqual([[]]);
});

test("the parts of the map have about 25 pages and lose no section", () => {
  const list = Array.from({ length: 12 }, (_, i) =>
    section(`Section ${i}`, i * 5 + 1, i * 5 + 5),
  );
  const outline = numberedOutline(documents, [
    { portion: portion(1, 60), list: { entries: list, facts: [] } },
  ]);
  const parts = mapParts(outline);
  expect(parts.map((part) => part.length)).toEqual([5, 5, 2]);
  expect(parts.flat()).toEqual(outline.entries.map(({ id }) => id));
});
