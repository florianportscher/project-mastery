import { expect, test } from "vitest";
import {
  promptBlocks,
  readable,
} from "@/features/developer/domain/prompt-text";

test("a prompt falls into the parts under its headings", () => {
  const sent =
    "AT MOST 9 TOPICS\n\nTHE SECTIONS OF THIS PART\n\nS1 Mean (Script p. 1, lecture)\n- Mean: an idea\n\nFACTS\nnone";
  expect(promptBlocks(sent)).toEqual([
    { title: "AT MOST 9 TOPICS", text: "" },
    {
      title: "THE SECTIONS OF THIS PART",
      text: "S1 Mean (Script p. 1, lecture)\n- Mean: an idea",
    },
    { title: "FACTS", text: "none" },
  ]);
  const slide = "Layers of the network\nPOOL LAYER\nReLU";
  expect(promptBlocks(slide)).toEqual([{ title: null, text: slide }]);
});

test("lines with the same columns become a table, others keep their breaks", () => {
  expect(readable("a1 | Mean | What?\na2 | Variance | Why?\nend")).toBe(
    "|  |  |  |\n| --- | --- | --- |\n| a1 | Mean | What? |\n| a2 | Variance | Why? |\n\nend",
  );
  expect(readable("a1 | P(A | B) | What?\na2 | Bayes | Why?")).toContain(
    "| a1 | P(A \\| B) | What? |\n| a2 | Bayes | Why? |",
  );
  expect(readable("[p. 3, content]\n- one\nuses: -")).toBe(
    "**p. 3, content**  \n- one  \n\nuses: -",
  );
  expect(readable("S1 Mean (Script p. 1, lecture)")).toBe(
    "**S1 Mean (Script p. 1, lecture)**",
  );
  expect(readable("a | b | c")).toBe("a | b | c");
});

test("the named parts of an answer become its headings", () => {
  expect(readable("=== THE CASE ===\nApples.\n=== CUT ===\nnone")).toBe(
    "**The case**  \nApples.  \n\n**Cut**  \nnone",
  );
});
