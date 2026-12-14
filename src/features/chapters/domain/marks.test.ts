import { expect, test } from "vitest";
import { markedRuns } from "./marks";

test("only the words that differ from the text before are marked", () => {
  expect(
    markedRuns(
      "A coin shows heads 9 times.\n\nIt is fair.",
      "A coin shows heads 8 times.\n\nIt is fair.",
    ),
  ).toEqual([
    { text: "A coin shows heads ", changed: false },
    { text: "8 ", changed: true },
    { text: "times.\n\nIt is fair.", changed: false },
  ]);
});

test("words added in the middle are marked, removed ones leave no mark", () => {
  const runs = markedRuns("one two three four", "one new two four");
  expect(runs.filter((run) => run.changed).map((run) => run.text)).toEqual([
    "new ",
  ]);
  expect(runs.map((run) => run.text).join("")).toBe("one new two four");
});

test("without a change, nothing is marked", () => {
  expect(markedRuns("same text", "same text")).toEqual([
    { text: "same text", changed: false },
  ]);
});
