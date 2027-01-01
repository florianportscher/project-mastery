import { describe, expect, test } from "vitest";
import {
  applyRepairs,
  chapterPassages,
  formProblems,
  markUncertain,
  problemsOf,
  splitChapter,
  tidyChapter,
  withoutBrokenDrawings,
  wordCount,
} from "./chapter";

const CHAPTER = `# When to swap

Ana bakes **one** cake less.
That frees 20 minutes. [[Trade notes p. 3]]

$$
\\frac{20}{10} = 2
$$

>> Ask who gives up less.

:::ask Does it stop?
No, it stays.

It never stops.
:::

\`\`\`draw bars
bar: Ana | 2
\`\`\`

[[show: Trade notes p. 4]]

| Step | Why |
|---|---|
| Divide | So |`;

describe("the passages of a chapter", () => {
  test("keep together what belongs together", () => {
    expect(chapterPassages(CHAPTER).map(({ part }) => part)).toMatchObject([
      { kind: "text", text: "# When to swap" },
      { kind: "text", text: expect.stringContaining("[[Trade notes p. 3]]") },
      { kind: "text", text: "$$\n\\frac{20}{10} = 2\n$$" },
      { kind: "key", text: "Ask who gives up less." },
      {
        kind: "question",
        question: "Does it stop?",
        answer: "No, it stays.\n\nIt never stops.",
      },
      { kind: "drawing", drawing: { bars: [{ label: "Ana" }] } },
      { kind: "figure", document: "Trade notes", page: 4 },
      { kind: "text", text: expect.stringContaining("| Divide | So |") },
    ]);
  });

  test("lose nothing of the text", () => {
    expect(splitChapter(CHAPTER).join("\n\n")).toBe(CHAPTER);
  });
});

test("a question that was closed before its answer is put right", () => {
  expect(tidyChapter(":::ask\nWhy?\n:::\n\nBecause.\n:::")).toBe(
    ":::ask Why?\nBecause.\n:::",
  );
});

test("a table without its header row gets one, so that it is shown", () => {
  const rows = "| Mail | in or out |\n| Picture | $|x|$ |";
  const shown = "|  |  |\n|---|---|\n" + rows;
  expect(tidyChapter(`Look:\n\n${rows}\n\nDone.`)).toBe(
    `Look:\n\n${shown}\n\nDone.`,
  );
  expect(tidyChapter(`|---|---|\n${rows}`)).toBe(shown);
  expect(tidyChapter(shown)).toBe(shown);
  expect(tidyChapter(CHAPTER)).toBe(CHAPTER);
  const formula = "$$\n|x| = |y|\n|a| = |b|\n$$";
  expect(tidyChapter(formula)).toBe(formula);
  const code = `\`\`\`draw tree\n${rows}\n\`\`\``;
  expect(tidyChapter(code)).toBe(code);
});

test("counts what is read, not drawings, places and long formulas", () => {
  expect(
    wordCount(
      "One two [[Notes p. 3]] three.\n$$a b$$\n```draw bars\nbar: x | 1\n```",
    ),
  ).toBe(3);
});

test("reads the findings of a check", () => {
  const answer = `=== CLAIMS ===
quote: not one of them
=== PROBLEMS ===

1. quote: "It never stops."
problem: It stops when Ben has no time left.
correct: It stops then.
weight: serious

quote: Ana bakes
problem: Small thing.
correct: -
weight: small`;

  expect(problemsOf(answer)).toEqual([
    {
      quote: "It never stops.",
      problem: "It stops when Ben has no time left.",
      correct: "It stops then.",
      serious: true,
    },
    {
      quote: "Ana bakes",
      problem: "Small thing.",
      correct: "-",
      serious: false,
    },
  ]);
  expect(problemsOf("=== PROBLEMS ===\nnone")).toEqual([]);
});

describe("form", () => {
  test("a good chapter has no problem", () => {
    expect(formProblems(CHAPTER)).toEqual([]);
  });

  test("finds what cannot be shown", () => {
    const broken = `A formula $\\frac{1}{$ here.

\`\`\`draw bars
bar: Ana | many
\`\`\`

:::ask Never closed?
Right.`;

    expect(formProblems(broken).map(({ problem }) => problem)).toEqual([
      expect.stringContaining("formula can't be displayed"),
      expect.stringContaining("drawing can't be made"),
      expect.stringContaining("not closed"),
    ]);
    expect(withoutBrokenDrawings(broken)).not.toContain("many");
  });
});

describe("repairs", () => {
  test("replace a passage although its line breaks were copied differently", () => {
    const answer = `=== PROBLEM 1 ===
decision: repair
=== REPLACE ===
cake less. That frees 20 minutes.
=== WITH ===
cake less, which costs $0 and frees 20 minutes.
=== PROBLEM 2 ===
decision: repair
=== REPLACE ===
It never stops.
=== WITH ===
nothing
=== PROBLEM 3 ===
decision: repair
=== REPLACE ===
This stands nowhere.
=== WITH ===
Something`;

    const repaired = applyRepairs(CHAPTER, answer);

    expect(repaired).toContain(
      "cake less, which costs $0 and frees 20 minutes. [[",
    );
    expect(repaired).not.toContain("never stops");
    expect(repaired).not.toContain("Something");
  });

  test("what stays open is marked where it stands", () => {
    const marked = markUncertain(CHAPTER, [
      { quote: "It never stops.", problem: "", correct: "", serious: true },
      { quote: "frees 20 minutes", problem: "", correct: "", serious: true },
    ]);

    expect(
      chapterPassages(marked)
        .filter(({ uncertain }) => uncertain)
        .map(({ part }) => part.kind),
    ).toEqual(["text", "question"]);
    expect(formProblems(marked)).toEqual([]);
  });
});
