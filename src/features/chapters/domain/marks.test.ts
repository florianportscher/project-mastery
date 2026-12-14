import { expect, test } from "vitest";
import { markedRuns } from "./marks";

const changed = (before: string, text: string) =>
  markedRuns(before, text)
    .filter((run) => run.changed)
    .map((run) => run.text);

test("a sentence with one new word is marked as a whole", () => {
  expect(
    markedRuns(
      "A coin shows heads 9 times. It is fair.",
      "A coin shows heads 8 times. It is fair.",
    ),
  ).toEqual([
    { text: "A coin shows heads 8 times. ", changed: true },
    { text: "It is fair.", changed: false },
  ]);
});

test("a new sentence is marked and a removed one leaves no mark", () => {
  expect(changed("One. Two. Four.", "One. New one. Four.")).toEqual([
    "New one. ",
  ]);
  expect(changed("One. Two. Four.", "One. Four.")).toEqual([]);
});

test("a rewritten paragraph is marked, an unchanged heading is not", () => {
  const before = "# Coins\n\nA coin is fair. It shows heads half the time.\n";
  const text = "# Coins\n\nHalf of all throws of a fair coin show heads.\n";
  expect(changed(before, text)).toEqual([
    "Half of all throws of a fair coin show heads.\n",
  ]);
});

test("without a change, nothing is marked", () => {
  expect(markedRuns("same text", "same text")).toEqual([
    { text: "same text", changed: false },
  ]);
});
