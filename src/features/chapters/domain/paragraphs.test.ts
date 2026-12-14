import { describe, expect, test } from "vitest";
import { numberedParagraphs, swapParagraphs } from "./paragraphs";

const chapter = "First.\n\n```svg\n<svg>\n\n</svg>\n```\n\nThird\nline.";

describe("paragraphs", () => {
  test("are numbered, a code block staying whole", () => {
    expect(numberedParagraphs(chapter)).toBe(
      "[1] First.\n\n[2] ```svg\n<svg>\n\n</svg>\n```\n\n[3] Third\nline.",
    );
  });

  test("swapping changes only the numbered ones, and ignores unknown numbers", () => {
    expect(
      swapParagraphs(chapter, [
        { number: 3, text: "New third." },
        { number: 7, text: "Lost." },
      ]),
    ).toBe("First.\n\n```svg\n<svg>\n\n</svg>\n```\n\nNew third.");
  });

  test("an empty text removes its paragraph", () => {
    expect(swapParagraphs(chapter, [{ number: 2, text: "" }])).toBe(
      "First.\n\nThird\nline.",
    );
  });
});
