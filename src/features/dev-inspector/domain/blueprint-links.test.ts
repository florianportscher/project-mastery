import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { BLUEPRINT_ANCHORS } from "@/features/dev-inspector/domain/blueprint-links";

/** GitHub's anchor of a heading. */
const slug = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N} -]/gu, "")
    .replace(/ /g, "-");

describe("BLUEPRINT_ANCHORS", () => {
  test("every anchor is a heading of the blueprint", () => {
    const headings = readFileSync("docs/tutoring-blueprint.md", "utf8")
      .split("\n")
      .filter((line) => /^#{1,6} /.test(line))
      .map((line) => slug(line.replace(/^#+ /, "")));
    for (const anchor of Object.values(BLUEPRINT_ANCHORS))
      expect(headings).toContain(anchor);
  });
});
