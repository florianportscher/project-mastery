import { describe, expect, test } from "vitest";
import { examCountdown } from "./exam-countdown";

const now = new Date("2026-11-29T15:00:00Z");

describe("examCountdown", () => {
  test.each([
    [null, "No exam date"],
    ["2026-12-29", "Dec 29, 2026 · 30 days left"],
    ["2026-11-30", "Nov 30, 2026 · 1 day left"],
    ["2026-11-29", "Nov 29, 2026 · Exam today"],
    ["2026-11-01", "Exam was on Nov 1, 2026"],
  ])("%s reads %s", (examDate, expected) => {
    expect(examCountdown(examDate, now)).toBe(expected);
  });
});
