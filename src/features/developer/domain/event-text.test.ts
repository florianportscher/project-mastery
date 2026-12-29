import { expect, test } from "vitest";
import {
  durationText,
  eventDetails,
  title,
} from "@/features/developer/domain/event-text";

test("names come out as words", () => {
  expect(title("parse_started")).toBe("Parse started");
  expect(title("continuesOnNextBatch")).toBe("Continues on next batch");
});

test("read pages say what each gave", () => {
  const data = {
    pages: [
      { page: 1, units: 1 },
      { page: 2, units: 3 },
      { page: 3, skipped: "titles" },
    ],
  };
  expect(eventDetails({ type: "pages_read", data })).toBe(
    "page 1: 1 unit · page 2: 3 units · page 3: skipped, titles",
  );
});

test("any other event lists its data, without what is empty", () => {
  expect(
    eventDetails({
      type: "parse_started",
      data: { name: "Lecture", toRead: 2, overlays: [], reason: null },
    }),
  ).toBe("name: Lecture · to read: 2");
  expect(eventDetails({ type: "parse_finished", data: {} })).toBe("");
  // Data of another shape is still shown.
  expect(eventDetails({ type: "pages_read", data: { pages: "x" } })).toBe(
    "pages: x",
  );
});

test("a call without an end is not finished", () => {
  const startedAt = "2026-12-29T10:00:00Z";
  expect(durationText({ startedAt, finishedAt: null })).toBe("not finished");
  expect(
    durationText({ startedAt, finishedAt: "2026-12-29T10:00:02.340Z" }),
  ).toBe("2.3 s");
});
