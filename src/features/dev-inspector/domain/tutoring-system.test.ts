import { readFileSync } from "node:fs";
import { describe, expect, test, vi } from "vitest";
import { BOXES } from "@/features/dev-inspector/domain/tutoring-system";
import changes from "@/features/dev-inspector/domain/tutoring-changes.json";

vi.mock("server-only", () => ({}));

describe("How tutoring works", () => {
  test("every box has a fingerprint, and every fingerprint a box", () => {
    const fingerprints = JSON.parse(
      readFileSync("evals/tutoring-fingerprints.json", "utf8"),
    ) as { boxes: Record<string, unknown> };
    expect(Object.keys(fingerprints.boxes).toSorted()).toEqual(
      Object.keys(BOXES).toSorted(),
    );
  });

  test("each change line names its box, date and, in CI, its PR", () => {
    for (const change of changes as Array<Record<string, unknown>>) {
      expect(Object.keys(BOXES)).toContain(change.box);
      expect(change.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(String(change.text).trim()).not.toBe("");
      if (process.env.CI)
        expect(
          change.pr,
          `Add the PR number to the change line "${String(change.text)}".`,
        ).toEqual(expect.any(Number));
    }
  });
});
