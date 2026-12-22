import { describe, expect, it } from "vitest";
import { normalizeSnapshot } from "./walk-snapshot";

describe("normalizeSnapshot", () => {
  it("removes refs, ids, dates, times and the port", () => {
    const raw = [
      "http://localhost:3123/courses/0b9f1c1e-5a1d-4f55-9a43-0c1f2e3d4a5b/map",
      '- button "New course" [ref=e8]',
      '- link "Linear Algebra I" [expanded=false, ref=e11]',
      '- StaticText "Created 2026-11-23T10:15:00.000Z, 3 minutes ago at 10:15 PM"',
    ].join("\n");
    expect(normalizeSnapshot(raw)).toBe(
      [
        "http://localhost:PORT/courses/<id>/map",
        '- button "New course"',
        '- link "Linear Algebra I" [expanded=false]',
        '- StaticText "Created <date>, <ago> at <time>"',
      ].join("\n"),
    );
  });
});
