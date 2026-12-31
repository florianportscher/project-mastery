import { describe, expect, test } from "vitest";
import { closedPages, type CourseMap } from "./course-map";
import {
  chosenPassages,
  contents,
  openPages,
  openPassages,
  organisation,
  passagesFor,
  passagesOf,
  searchPassages,
  sheet,
  type SourceChunk,
  withoutPages,
} from "./passages";

const documents = [
  { id: "D1", materialId: "script", name: "Script" },
  { id: "D2", materialId: "exam", name: "Exam 2025" },
];
const at = (
  document: string,
  from: number,
  to: number,
  pages = [from, to],
) => ({
  document,
  from,
  to,
  pageFrom: pages[0]!,
  pageTo: pages[1]!,
});
const topic = (id: string, title: string, place: ReturnType<typeof at>) => ({
  id,
  part: "P1",
  title,
  question: "",
  terms: [],
  places: [place],
  needs: [],
});
/** A script with an exercise and its solution, and an exam. */
const map: CourseMap = {
  documents,
  parts: [
    {
      id: "P1",
      title: "Script",
      kind: "teaching",
      place: at("D1", 1, 4, [1, 5]),
      aside: [{ place: at("D1", 1, 1), why: "organisation" }],
      printed: "",
      plan: "",
      gone: false,
      copies: [],
      repeats: null,
      calls: {},
    },
    {
      id: "P2",
      title: "Exam 2025",
      kind: "exam",
      place: at("D2", 1, 1),
      aside: [],
      printed: "",
      plan: "",
      gone: false,
      copies: [],
      repeats: null,
      calls: {},
    },
  ],
  topics: [
    topic("t1", "Mean", at("D1", 1, 1)),
    topic("t2", "Variance", at("D1", 2, 2, [3, 3])),
  ],
  questions: [
    {
      id: "q1",
      part: "P1",
      label: "Sheet 1",
      asks: "Compute it",
      points: null,
      place: at("D1", 3, 3, [5, 5]),
      topic: "t2",
      announced: null,
      solutions: [at("D1", 4, 4, [5, 5])],
    },
    {
      id: "q2",
      part: "P2",
      label: "Problem 1",
      asks: "SECRET",
      points: 10,
      place: at("D2", 1, 1),
      topic: "t2",
      announced: null,
      solutions: [],
    },
  ],
  announced: [],
  calls: {},
};
const chunk = (
  material_id: string,
  page: number,
  markdown: string,
  label = "content",
): SourceChunk => ({
  material_id,
  page_from: page,
  page_to: page,
  heading: null,
  label,
  markdown,
});
const chunks = [
  chunk("script", 1, "The mean is typical."),
  chunk("exam", 1, "SECRET problem", "exercise"),
  chunk("script", 3, "The variance is a spread."),
  chunk("script", 5, "Compute the variance of 1, 2, 3.", "exercise"),
  chunk("script", 5, "It is 2/3, a SOLUTION.", "solution"),
];
const passages = passagesOf(documents, chunks);

test("an exam kept for the end is in no passage", () => {
  const open = openPassages(map, chunks, ["P2"]);

  expect(open.map(({ id }) => id)).toEqual(["D1.1", "D1.2", "D1.3", "D1.4"]);
  expect(sheet(open)).not.toContain("SECRET");
  expect(contents(map, ["P2"])).not.toMatch(/Exam|Problem|SECRET/);
  expect(contents(map, [])).toContain("D2 p. 1 | Problem 1: SECRET | task");
});

test("of an exam in the file of the lectures only its own passages are closed", () => {
  const exam = { ...map.parts[1]!, place: at("D1", 3, 4, [5, 5]) };
  const open = openPassages(
    { ...map, parts: [{ ...map.parts[0]!, place: at("D1", 1, 2) }, exam] },
    chunks,
    ["P2"],
  );
  expect(open.map(({ id }) => id)).toEqual(["D1.1", "D1.2", "D2.1"]);
});

test("a topic has its lecture, its tasks and their printed solutions apart", () => {
  const found = passagesFor(map.topics[1]!, map, passages);

  expect(found.lecture.map(({ id }) => id)).toEqual(["D1.2"]);
  expect(found.exercises.map(({ id }) => id)).toEqual(["D1.3", "D2.1"]);
  expect(found.solutions.map(({ id }) => id)).toEqual(["D1.4"]);
});

test("the best exercises come first, and one with nothing to solve is apart", () => {
  const [exercise, examQuestion] = map.questions;
  const graded = (weight: "little" | "none"): CourseMap => ({
    ...map,
    groups: [{ id: "G1", name: "Checks", weight }],
    questions: [{ ...exercise!, group: "G1" }, examQuestion!],
  });
  const ids = (weight: "little" | "none") => {
    const { exercises, openers } = passagesFor(
      map.topics[1]!,
      graded(weight),
      passages,
    );
    return [exercises, openers].map((all) => all.map(({ id }) => id));
  };
  expect(ids("little")).toEqual([["D2.1", "D1.3"], []]);
  expect(ids("none")).toEqual([["D2.1"], ["D1.3"]]);
  // What the slide explains inside such an exercise goes on being taught.
  const [first, content, last] = [1, 2, 3].map((number) => ({
    ...passages.find(({ id }) => id === "D1.3")!,
    id: `X.${number}`,
    number: 10 + number,
    label: number === 2 ? ("content" as const) : ("exercise" as const),
  }));
  const spanning = at("D1", 11, 13);
  const found = passagesFor(
    { id: "t2", places: [spanning] },
    {
      groups: [],
      questions: [
        { ...exercise!, topic: "t2", place: spanning, weight: "none" },
      ],
    },
    [first!, { ...content!, label: "content" }, last!],
  );
  expect(found.lecture.map(({ id }) => id)).toEqual(["X.2"]);
  expect(found.openers.map(({ id }) => id)).toEqual(["X.1", "X.3"]);
  expect(contents(graded("little"), [])).toContain("Compute it | task");
  expect(contents(graded("none"), [])).toContain("Compute it | to think about");
});

test("in a document of solutions every passage is one", () => {
  const solutions = { ...map.parts[1]!, kind: "solutions" as const };
  const open = openPassages(
    { ...map, parts: [map.parts[0]!, solutions] },
    chunks,
    [],
  );
  expect(open.at(-1)).toMatchObject({ id: "D2.1", label: "solution" });
});

test("what the lectures print about the course is told once", () => {
  const twice = [...passages, { ...passages[0]!, id: "D1.9", number: 1 }];
  expect(organisation(map, twice)).toBe(
    "[Script p. 1]\n\nThe mean is typical.",
  );
});

describe("what a model can look up", () => {
  test("opens pages without printed solutions", () => {
    const answer = openPages(passages, { document: "D1", from: 3, to: 5 });

    expect(answer).toContain("(D1.2) The variance is a spread.");
    expect(answer).toContain("stay closed");
    expect(answer).not.toContain("SOLUTION");
  });

  test("says which pages it can take when there is nothing", () => {
    expect(openPages(passages, { document: "D9", from: 1, to: 1 })).toMatch(
      /Nothing on D9 p\. 1/,
    );
  });

  test("finds words with other endings, the rare ones first", () => {
    const answer = searchPassages(passages, "variances of the mean");

    expect(answer.split("\n")[0]).toContain("D1.1");
    expect(answer).toContain("(D1.2)");
    expect(answer).not.toContain("SOLUTION");
    expect(searchPassages(passages, "gradient")).toMatch(/Nothing for/);
  });
});

test("reads the choice by role and drops solutions and unknown ids", () => {
  const chosen = chosenPassages(
    `D1.1-D1.2 | core | what it is
- D1.3, D1.4 | exercise | tests it
D7.1 | example | does not exist
D1.1-D1.99999999 | reminder | too much`,
    passages,
  );

  expect(chosen.core.map(({ id }) => id)).toEqual(["D1.1", "D1.2"]);
  expect(chosen.exercise.map(({ id }) => id)).toEqual(["D1.3"]);
  expect(chosen.example).toEqual([]);
});

test("a sheet names each place once and says when it is cut", () => {
  expect(sheet(passages.slice(0, 1))).toBe(
    "[Script p. 1]\n\nThe mean is typical.",
  );
  expect(sheet(passages, { most: 30 })).toMatch(/left out here/);
});

test("a sheet loses what it holds of an exam that is kept for the end", () => {
  const text =
    "[Script p. 1]\n\nA.\n\n[Exam 2025 p. 1-2]\n\nSecret.\n\nMore.\n\nFROM EARLIER TOPICS\n[Script p. 4]\n\nB.";

  expect(withoutPages(text, closedPages(map, [map.parts[1]!.id]))).toBe(
    "[Script p. 1]\n\nA.\n\nFROM EARLIER TOPICS\n[Script p. 4]\n\nB.",
  );
  expect(withoutPages(text, [])).toBe(text);
});
