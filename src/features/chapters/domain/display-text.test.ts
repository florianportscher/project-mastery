import { describe, expect, test } from "vitest";
import {
  displayText,
  parseSourceUrl,
  textParts,
  withMarks,
} from "@/features/chapters/domain/display-text";

const MATERIAL = "aaaaaaaa-0000-4000-8000-0000000000a1";

describe("withMarks", () => {
  test("marks the sentences that changed, line by line", () => {
    expect(withMarks("One two. Same.", "One 2. Same.")).toBe(
      "<mark>One 2.</mark> Same.",
    );
  });

  test("keeps the block marker outside the mark", () => {
    expect(withMarks("- one", "- one\n- two words")).toBe(
      "- one\n- <mark>two words</mark>",
    );
  });

  test("leaves formulas, code and links unmarked", () => {
    const text = "A $x^2$ here\n\n```py\nnew = 1\n```\n\nSee [p. 3](a#3)";
    expect(withMarks("", text)).toBe(text);
  });

  test("marks nothing when nothing changed", () => {
    expect(withMarks("Same text.", "Same text.")).toBe("Same text.");
  });
});

describe("displayText", () => {
  test("drops what points to a deleted Material and links the rest", () => {
    const text = `See [p. 4](${MATERIAL}#4) and [p. 5](gone#5).\n\n![Plot](gone#5/1)\n\n![Fig](${MATERIAL}#4/2)`;
    const shown = displayText({
      text,
      previousText: null,
      materialIds: new Set([MATERIAL]),
    });
    expect(shown).toContain(`[p. 4](https://source.local/${MATERIAL}/4)`);
    expect(shown).toContain("and p. 5.");
    expect(shown).not.toContain("Plot");
    expect(shown).toContain(`![Fig](https://source.local/${MATERIAL}/4/2)`);
  });
});

describe("displayText added marker", () => {
  const shown = (text: string) =>
    displayText({ text, previousText: null, materialIds: new Set() });

  test("becomes a link, also next to punctuation and inside a fold", () => {
    expect(shown("A rule. [added] Next.")).toBe(
      "A rule.[†](https://added.local/) Next.",
    );
    expect(shown("A rule [added].")).toBe("A rule[†](https://added.local/).");
    expect(
      shown("> <details>\n>\n> The fact [added]\n>\n> </details>"),
    ).toContain("The fact[†](https://added.local/)");
  });
});

describe("parseSourceUrl", () => {
  test("reads a page link and a picture, and nothing else", () => {
    expect(parseSourceUrl(`https://source.local/${MATERIAL}/4`)).toEqual({
      materialId: MATERIAL,
      page: 4,
      picture: null,
    });
    expect(
      parseSourceUrl(`https://source.local/${MATERIAL}/4/2`)?.picture,
    ).toBe(2);
    expect(parseSourceUrl("https://example.com/a/4")).toBeNull();
  });
});

describe("textParts", () => {
  test("splits a drawing out of the Markdown", () => {
    expect(textParts("Before\n\n```svg\n<svg/>\n```\n\nAfter")).toEqual([
      { kind: "markdown", text: "Before\n\n" },
      { kind: "svg", svg: "<svg/>" },
      { kind: "markdown", text: "\n\nAfter" },
    ]);
  });
});
