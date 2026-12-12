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

  test.each([
    // Berlin 00:30 on the exam day is still the evening before in UTC.
    ["2026-12-10T23:30:00Z", "Europe/Berlin", "Dec 11, 2026 · Exam today"],
    ["2026-12-10T23:30:00Z", undefined, "Dec 11, 2026 · 1 day left"],
    // New York 19:30 the evening before is already the next day in UTC.
    ["2026-12-11T00:30:00Z", "America/New_York", "Dec 11, 2026 · 1 day left"],
    ["2026-12-11T00:30:00Z", undefined, "Dec 11, 2026 · Exam today"],
  ])("exam on Dec 11 at %s in %s reads %s", (instant, zone, expected) => {
    expect(examCountdown("2026-12-11", new Date(instant), zone)).toBe(expected);
  });

  test("counts with the summer offset", () => {
    const berlin = new Date("2026-07-09T22:30:00Z");
    expect(examCountdown("2026-07-10", berlin, "Europe/Berlin")).toBe(
      "Jul 10, 2026 · Exam today",
    );
    const newYork = new Date("2026-07-10T03:30:00Z");
    expect(examCountdown("2026-07-10", newYork, "America/New_York")).toBe(
      "Jul 10, 2026 · 1 day left",
    );
  });
});
