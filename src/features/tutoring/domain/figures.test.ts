import { describe, expect, test } from "vitest";
import { figurePages, namedFigures } from "./figures";
import type { Passage } from "./passages";

const documents = [
  { id: "D1", materialId: "sheet", name: "Sheet 1" },
  { id: "D2", materialId: "solutions", name: "Sheet 1, solved" },
];
const passage = (
  document: string,
  pageFrom: number,
  pageTo: number,
  label = "exercise",
): Passage => ({
  id: `${document}.${pageFrom}-${label}`,
  document,
  number: 1,
  documentName: document,
  pageFrom,
  pageTo,
  heading: null,
  label,
  markdown: "",
});
const pictured = [
  { materialId: "sheet", page: 1 },
  { materialId: "sheet", page: 2 },
  { materialId: "sheet", page: 4 },
  { materialId: "solutions", page: 1 },
];
const page = (materialId: string, document: string, number: number) => ({
  materialId,
  document,
  page: number,
});

describe("the figures of a topic", () => {
  test("are the pictured pages of its exercises, also in the middle of one", () => {
    const exercises = [passage("D1", 2, 4), passage("D1", 4, 4)];

    expect(
      figurePages({ exercises, solutions: [] }, documents, [], pictured),
    ).toEqual({
      shown: [page("sheet", "Sheet 1", 2), page("sheet", "Sheet 1", 4)],
      hidden: [],
    });
  });

  test("are never shown from a page with a solution on it", () => {
    const exercises = [passage("D1", 1, 2)];
    // Printed under the exercise on page 2, and in a document of its own.
    const solutions = [
      passage("D1", 2, 2, "solution"),
      passage("D2", 1, 1, "solution"),
    ];

    expect(
      figurePages({ exercises, solutions }, documents, solutions, pictured),
    ).toEqual({
      shown: [page("sheet", "Sheet 1", 1)],
      hidden: [
        page("sheet", "Sheet 1", 2),
        page("solutions", "Sheet 1, solved", 1),
      ],
    });
  });

  test("a solution of another topic closes its page as well", () => {
    const exercises = [passage("D1", 1, 1)];
    const elsewhere = passage("D1", 1, 1, "solution");

    expect(
      figurePages(
        { exercises, solutions: [] },
        documents,
        [elsewhere],
        pictured,
      ).shown,
    ).toEqual([]);
  });

  test("are eight pages at most", () => {
    const exercises = [passage("D1", 1, 20)];
    const many = Array.from({ length: 20 }, (_, i) => ({
      materialId: "sheet",
      page: i + 1,
    }));

    expect(
      figurePages({ exercises, solutions: [] }, documents, [], many).shown,
    ).toHaveLength(8);
  });
});

describe("the figures an answer names", () => {
  const shown = [page("sheet", "Sheet 1", 1), page("sheet", "Sheet 1", 12)];

  test.each([
    ["none", []],
    ["", []],
    ["Sheet 1 p. 1", [shown[0]]],
    ["- Sheet 1 p. 12.\n[[Sheet 1 p. 1]]", [shown[1], shown[0]]],
    ["Sheet 1 p. 1\nSheet 1 p. 1", [shown[0]]],
    ["**Sheet 1 p. 1**", [shown[0]]],
    ["[[Sheet 1 p.12]]", [shown[1]]],
    ["Sheet 1 p. 1 (the graph).", [shown[0]]],
  ])("%j", (text, expected) => {
    expect(namedFigures(text, shown)).toEqual(expected);
  });

  const bracketed = page("sheet", "[WS24] Sheet", 1);

  test.each([
    "[WS24] Sheet p. 1",
    "[[WS24] Sheet p. 1]",
    "[[[WS24] Sheet p. 1]]",
    "* `[WS24] Sheet p. 1`.",
  ])("%j names a Material whose name has a bracket", (text) => {
    expect(namedFigures(text, [bracketed])).toEqual([bracketed]);
  });

  test.each([
    "Sheet 1 p. 2",
    "Exam p. 1",
    "the figure",
    "Sheet 1 p. 1\nx",
    // Two pages on one line: none may be dropped.
    "Sheet 1 p. 1-12",
    "Sheet 1 p. 1, p. 12",
    "Sheet 1 p. 1, Sheet 1 p. 12",
  ])("%j cannot be shown", (text) => {
    expect(namedFigures(text, shown)).toBeNull();
  });
});
