import { readFileSync } from "node:fs";
import { describe, expect, test, vi } from "vitest";
import { PROMPT_SECTIONS } from "@/features/dev-inspector/domain/prompt-parts";
import {
  BOXES,
  callBox,
  levelTable,
} from "@/features/dev-inspector/domain/tutoring-boxes";
import { HARNESS_PARTS } from "@/features/dev-inspector/domain/tutoring-harness";
import {
  changesSince,
  recentChanges,
} from "@/features/dev-inspector/domain/tutoring-system";
import changes from "@/features/dev-inspector/domain/tutoring-changes.json";

vi.mock("server-only", () => ({}));

describe("How tutoring works", () => {
  test("every box has a fingerprint, and every fingerprint a box", () => {
    const fingerprints = JSON.parse(
      readFileSync("evals/tutoring-fingerprints.json", "utf8"),
    ) as { boxes: Record<string, unknown> };
    expect(Object.keys(fingerprints.boxes).toSorted()).toEqual(
      [...Object.keys(BOXES), ...Object.keys(HARNESS_PARTS)].toSorted(),
    );
  });

  test("every tutoring call belongs to exactly one box", () => {
    const calls = Object.values(BOXES).flatMap((box) => box.calls);
    expect(calls.toSorted()).toEqual(Object.keys(PROMPT_SECTIONS).toSorted());
  });

  test("a background box sits below a step of the path", () => {
    for (const box of Object.values(BOXES))
      if (box.below) expect(BOXES[box.below].below).toBeUndefined();
  });

  test("the levels table is what the levels calculate", () => {
    const row = (results: string) =>
      levelTable().rows.find((cells) => cells[0] === results);
    expect(row("day 1 right")).toEqual([
      "day 1 right",
      "Alone",
      "next day",
      "—",
    ]);
    expect(row("day 1 right, day 2 right")?.slice(1, 3)).toEqual([
      "Kept",
      "after 3 days",
    ]);
    expect(row("day 1 right, day 2 right, exam 4 days later")?.[2]).toBe(
      "after 2 days",
    );
    expect(row("day 1 with help")?.slice(1)).toEqual([
      "With help",
      "—",
      "a short question",
    ]);
  });

  test("recently changed lists the newest changes first", () => {
    const line = (date: string) => ({ box: "plan", date, text: date, pr: 1 });
    const many = Array.from({ length: 12 }, (_, i) =>
      line(`2027-01-${String(i + 1).padStart(2, "0")}`),
    );
    const recent = recentChanges(many);
    expect(recent).toHaveLength(10);
    expect(recent[0]?.date).toBe("2027-01-12");
  });

  test("a session report shows the changes from the day it started on", () => {
    const changes = [
      { box: "chapter", date: "2027-01-04", text: "before", pr: 1 },
      { box: "chapter", date: "2027-01-05", text: "same day", pr: 2 },
      { box: "chapter", date: "2027-01-09", text: "later", pr: 3 },
      { box: "plan", date: "2027-01-09", text: "other box", pr: 4 },
    ];
    expect(
      changesSince(changes, "chapter", "2027-01-05").map((c) => c.text),
    ).toEqual(["later", "same day"]);
  });

  test("a report's call opens the box that makes it", () => {
    expect(callBox("check")).toBe("chapter");
    expect(callBox("brief-reply")).toBeNull();
  });

  test("each change line names its box, date and, in CI, its PR", () => {
    for (const change of changes as Array<Record<string, unknown>>) {
      expect([...Object.keys(BOXES), ...Object.keys(HARNESS_PARTS)]).toContain(
        change.box,
      );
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
