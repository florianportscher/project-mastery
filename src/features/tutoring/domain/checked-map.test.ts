import { expect, test } from "vitest";
import { checkedMap, partsToCheck } from "./checked-map";
import { closedParts, oldExams, type CourseMap } from "./course-map";
import type { Passage } from "./passages";

const TASKS =
  "A bakery weighs ten loaves and writes down the weights. Compute the mean and the median of the weights and say which of the two describes the loaves better. Then compute the variance.";
const OTHER_NUMBERS =
  "A bakery weighs 25 rolls and notes 7 prices. Compute the range and the mode of the 25 prices and draw both as a plot. Then give the quartiles of 9 rolls.";

const passage = (
  document: string,
  number: number,
  label: string,
  markdown: string,
): Passage => ({
  id: `${document}.${number}`,
  document,
  number,
  documentName: document,
  pageFrom: number,
  pageTo: number,
  heading: null,
  label,
  markdown,
});
const at = (document: string, from: number, to = from) => ({
  document,
  from,
  to,
  pageFrom: from,
  pageTo: to,
});
const part = (
  id: string,
  kind: CourseMap["parts"][number]["kind"],
  place: ReturnType<typeof at>,
) => ({
  id,
  title: id,
  kind,
  place,
  aside: [],
  printed: "",
  plan: "",
  gone: false,
  copies: [],
  repeats: null,
  calls: {},
});

const map: CourseMap = {
  documents: ["D1", "D2", "D3"].map((id) => ({ id, materialId: id, name: id })),
  parts: [
    part("P1", "teaching", at("D1", 1)),
    part("P2", "exam", at("D2", 1, 3)),
    part("P3", "exam", at("D3", 1, 2)),
    part("P4", "exam", at("D3", 3)),
    part("P5", "solutions", at("D3", 4, 5)),
  ],
  topics: [],
  questions: [
    {
      id: "q1",
      part: "P2",
      label: "Problem 1",
      asks: "",
      points: null,
      place: at("D2", 2),
      topic: null,
      announced: null,
      solutions: [at("D3", 4)],
    },
  ],
  announced: [],
  calls: {},
};
const passages = [
  passage("D1", 1, "content", TASKS),
  passage("D2", 1, "admin", "Name, number, signature"),
  passage("D2", 2, "exercise", TASKS),
  passage("D2", 3, "exercise", "Problem 2: one that no call listed"),
  // The same exam, read a second time and with its solutions.
  passage("D3", 1, "exercise", TASKS.replace("ten", "10")),
  passage("D3", 2, "solution", "The mean is 750 g."),
  passage("D3", 3, "exercise", OTHER_NUMBERS),
  passage("D3", 4, "solution", "The mean is 750 g."),
  passage("D3", 5, "content", "Something else"),
];
const partOf = (id: string) =>
  checkedMap(map, passages).parts.find((each) => each.id === id)!;

test("finds the exam that is printed twice, and not one that is only alike", () => {
  expect(partsToCheck(map).map(({ id }) => id)).toEqual([
    "P2",
    "P3",
    "P4",
    "P5",
  ]);
  expect(partOf("P2")).toMatchObject({ copies: ["P3"], repeats: null });
  expect(partOf("P3")).toMatchObject({ copies: ["P2"], repeats: "P2" });
  expect(partOf("P4")).toMatchObject({ copies: [], repeats: null });
  // A lecture that explains the same is no copy and stays as it is.
  expect(partOf("P1")).toEqual(map.parts[0]);
});

test("names what no question and no solution has", () => {
  expect(partOf("P2").aside).toEqual([
    { place: at("D2", 1), why: "about the exam or the sheet" },
    { place: at("D2", 3), why: "no question was found here" },
  ]);
  expect(partOf("P5").aside).toEqual([
    { place: at("D3", 5), why: "solves no known question" },
  ]);
});

test("an exam that is also in a collection of exams can be kept by itself", () => {
  const collection: CourseMap = {
    ...map,
    parts: [
      part("P1", "exam", at("D1", 1)),
      part("P2", "exam", at("D2", 1, 2)),
      part("P3", "exam", at("D3", 1)),
    ],
    questions: [],
  };
  const checked = checkedMap(collection, [
    passage("D1", 1, "exercise", TASKS),
    passage("D2", 1, "exercise", TASKS),
    passage("D2", 2, "exercise", OTHER_NUMBERS),
    passage("D3", 1, "exercise", OTHER_NUMBERS),
  ]);
  const closed = (kept: string) =>
    closedParts(checked, [kept]).map(({ id }) => id);

  expect(oldExams(checked).map(({ part: { id } }) => id)).toEqual([
    "P1",
    "P2",
    "P3",
  ]);
  expect(closed("P1")).toEqual(["P1", "P2"]);
  expect(closed("P2")).toEqual(["P1", "P2", "P3"]);
  expect(closed("P3")).toEqual(["P2", "P3"]);
});
