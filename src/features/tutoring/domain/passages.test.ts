import { describe, expect, test } from "vitest";
import type { Entry, Outline } from "./outline";
import {
  chosenPassages,
  contents,
  openDocuments,
  openPages,
  passagesFor,
  passagesOf,
  searchPassages,
  sheet,
  type SourceChunk,
  withoutDocuments,
} from "./passages";

const documents = [
  { id: "D1", materialId: "script", name: "Script" },
  { id: "D2", materialId: "exam", name: "Exam 2025" },
];
const entry = (over: Partial<Entry>): Entry => ({
  id: "S1",
  type: "section",
  document: "D1",
  title: "Mean",
  pageFrom: 1,
  pageTo: 2,
  kind: "lecture",
  about: "",
  uses: "",
  assumes: "",
  points: null,
  parts: [],
  ...over,
});
const outline: Outline = {
  documents,
  entries: [
    entry({}),
    entry({ id: "S2", title: "Variance", pageFrom: 3, pageTo: 4 }),
    entry({
      id: "T1",
      type: "task",
      kind: "exercise",
      title: "Sheet 1",
      pageFrom: 5,
      pageTo: 5,
    }),
    entry({
      id: "T2",
      type: "task",
      kind: "exam",
      document: "D2",
      title: "Problem 1",
      pageFrom: 1,
      pageTo: 1,
    }),
  ],
  facts: [],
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

test("a Material kept for the end is in no passage", () => {
  const open = passagesOf(openDocuments(outline, ["exam"]), chunks);

  expect(open.map(({ id }) => id)).toEqual(["D1.1", "D1.2", "D1.3", "D1.4"]);
  expect(sheet(open)).not.toContain("SECRET");
  expect(contents(outline, openDocuments(outline, ["exam"]))).not.toMatch(
    /Exam|Problem/,
  );
});

test("a topic has its lecture, its tasks and their printed solutions apart", () => {
  const found = passagesFor(
    { sections: ["S2"], tasks: ["T1.2", "T2"] },
    outline,
    passages,
  );

  expect(found.lecture.map(({ id }) => id)).toEqual(["D1.2"]);
  expect(found.exercises.map(({ id }) => id)).toEqual(["D1.3", "D2.1"]);
  expect(found.solutions.map(({ id }) => id)).toEqual(["D1.4"]);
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

test("a sheet loses what it holds of a document that is kept for the end", () => {
  const text =
    "[Script p. 1]\n\nA.\n\n[Exam p. 2-3]\n\nSecret.\n\nMore.\n\nFROM EARLIER TOPICS\n[Script p. 4]\n\nB.";

  expect(withoutDocuments(text, ["Exam"])).toBe(
    "[Script p. 1]\n\nA.\n\nFROM EARLIER TOPICS\n[Script p. 4]\n\nB.",
  );
  expect(withoutDocuments(text, [])).toBe(text);
});
