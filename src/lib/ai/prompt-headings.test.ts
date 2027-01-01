// @vitest-environment node
import { globSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { sentHeadings } from "@/lib/ai/prompt-headings";

test("only our own headings are named, never a line of the material", () => {
  const sent =
    "THE TOPIC\nMean\n\nPAGES\n[p. 3]\n\nGIVEN THE MATRIX, SHOW THAT ITS RANK IS TWO\nIt is.\n\nTHE RESULT IS FOUR\n\nTHE TOPIC\nagain";
  expect(sentHeadings(sent)).toEqual(["the topic", "pages"]);
  // Inside a text, as on a slide, even the same words are the material's.
  expect(sentHeadings("Layers\nPAGES\nMore")).toEqual([]);
});

/** Headings in the code that builds prompts: a line of capitals of its own. */
const headingsIn = (code: string) =>
  [
    ...code.matchAll(/(?:^|[`"]|\\n)([A-Z][A-Z ,'’()-]{3,})(?=\n|\\n|",?$)/gm),
  ].map(([, heading]) => heading!);

test("every heading that a prompt sets is known", () => {
  const files = globSync("src/features/tutoring/{ai,domain}/*.ts").concat(
    globSync("src/features/tutoring/workflows/*-steps.ts"),
  );
  const found = files
    .filter((file) => !file.endsWith(".test.ts"))
    .flatMap((file) => headingsIn(readFileSync(file, "utf8")));
  expect(found).toContain("WHAT ELSE THE MATERIAL CONTAINS");
  expect(found).toContain("QUESTIONS");
  expect(
    [...new Set(found)].filter((heading) => sentHeadings(heading).length === 0),
  ).toEqual([]);
});
