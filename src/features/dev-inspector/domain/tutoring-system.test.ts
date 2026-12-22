import { describe, expect, test, vi } from "vitest";
import { PROMPT_SECTIONS } from "@/features/dev-inspector/domain/prompt-parts";
import {
  BOXES,
  callBox,
  levelTable,
} from "@/features/dev-inspector/domain/tutoring-boxes";

vi.mock("server-only", () => ({}));

describe("How tutoring works", () => {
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

  test("a report's call opens the box that makes it", () => {
    expect(callBox("check")).toBe("chapter");
    expect(callBox("brief-reply")).toBeNull();
  });
});
