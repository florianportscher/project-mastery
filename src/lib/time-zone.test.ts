import { describe, expect, test } from "vitest";
import { localDay, localDayStart, validTimeZone } from "./time-zone";

describe("localDay", () => {
  test.each([
    ["2026-12-09T23:30:00Z", "Europe/Berlin", "2026-12-10"],
    ["2026-12-09T23:30:00Z", "America/New_York", "2026-12-09"],
    ["2026-12-10T00:30:00Z", "America/New_York", "2026-12-09"],
    ["2026-07-09T22:30:00Z", "Europe/Berlin", "2026-07-10"],
    ["2026-07-09T22:30:00Z", "UTC", "2026-07-09"],
    ["2026-07-09T22:30:00Z", undefined, "2026-07-09"],
  ])("%s in %s is %s", (instant, zone, expected) => {
    expect(localDay(instant, zone)).toBe(expected);
  });
});

describe("localDayStart", () => {
  test.each([
    ["2026-12-10", "Europe/Berlin", "2026-12-09T23:00:00.000Z"],
    ["2026-07-10", "Europe/Berlin", "2026-07-09T22:00:00.000Z"],
    ["2026-12-10", "America/New_York", "2026-12-10T05:00:00.000Z"],
    ["2026-07-10", "America/New_York", "2026-07-10T04:00:00.000Z"],
    ["2026-12-10", "UTC", "2026-12-10T00:00:00.000Z"],
  ])("%s in %s starts at %s", (day, zone, expected) => {
    expect(localDayStart(day, zone).toISOString()).toBe(expected);
  });
});

test("validTimeZone falls back to UTC", () => {
  expect(validTimeZone("Europe/Berlin")).toBe("Europe/Berlin");
  expect(validTimeZone("Mars/Base")).toBe("UTC");
  expect(validTimeZone(undefined)).toBe("UTC");
});
