import { describe, expect, test } from "vitest";
import {
  applyRepairs,
  chapterPassages,
  cutsOf,
  formProblems,
  isBroken,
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
      // Highlighted in a chapter from before, and a normal sentence now.
      { kind: "text", text: "Ask who gives up less." },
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

test("a figure stands alone, also when the writer went on beside it", () => {
  expect(tidyChapter("Look:\n[[show: Notes p. 4]] The curve falls.")).toBe(
    "Look:\n\n[[show: Notes p. 4]]\n\nThe curve falls.",
  );
});

test("what the reader could do without becomes problems for the correction", () => {
  const cuts = cutsOf(
    '=== CUT ===\n- "In other words, a cake" | says it twice\n2. The a | b table | not needed\nnone',
  );
  expect(cuts.map(({ quote }) => quote)).toEqual([
    "In other words, a cake",
    "The a | b table",
  ]);
  expect(cuts[0]).toMatchObject({
    problem: expect.stringContaining("says it twice"),
    serious: false,
  });
  expect(cutsOf("=== CUT ===\nnone")).toEqual([]);
});

test.each([
  ["one end of a formula", "20 minutes. [[Trade notes p. 3]]\n\n$$", true],
  ["the line of a question", ":::ask Does it stop?\n", true],
  ["the end of a question", "It never stops.\n:::", true],
  ["the start of a drawing", "```draw bars\n", true],
  ["a whole question", CHAPTER.match(/:::ask[^]*?\n:::\n/)![0], false],
  ["a whole formula", CHAPTER.match(/\$\$[^]*?\$\$\n/)![0], false],
])("a repair that deletes %s", (_, gone, broken) => {
  expect(CHAPTER).toContain(gone);
  expect(
    isBroken(
      CHAPTER,
      CHAPTER.replace(gone, () => ""),
    ),
  ).toBe(broken);
});

test("a repair that ends inside a formula of a sentence breaks it", () => {
  const text = "So a cake costs $20 / 10 = 2$ loaves. Ben pays $1$ loaf.";
  expect(isBroken(text, text.replace("So a cake costs $20 / 10", ""))).toBe(
    true,
  );
  expect(isBroken(text, "Ben pays $1$ loaf.")).toBe(false);
});
