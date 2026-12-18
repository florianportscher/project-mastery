import { describe, expect, test } from "vitest";
import {
  callsOfSession,
  callTotals,
} from "@/features/dev-inspector/domain/session-calls";
import { devCall } from "@/features/dev-inspector/domain/testing";

const at = (time: string) => `2026-12-01T${time}:00Z`;
const session = {
  id: "s1",
  chapterId: "c1",
  taskIds: ["t1"],
  startedAt: at("10:00"),
  finishedAt: at("11:00"),
  own: false,
};
const found = (
  over: Partial<typeof session>,
  calls: Parameters<typeof devCall>[0][],
) =>
  callsOfSession({ ...session, ...over }, calls.map(devCall)).map((c) => c.id);

describe("callsOfSession", () => {
  test("calls naming the session, its chapter or a task", () => {
    expect(
      found({}, [
        { id: "a", refs: ["s1"] },
        { id: "b", refs: ["c1"] },
        { id: "c", refs: ["t1"] },
        { id: "d", refs: ["other"] },
      ]),
    ).toEqual(["a", "b", "c"]);
  });

  test("graph calls while it ran", () => {
    expect(
      found({}, [
        { id: "before", name: "graph", startTime: at("09:59") },
        { id: "during", name: "graph", startTime: at("10:30") },
        { id: "after", name: "graph", startTime: at("11:01") },
      ]),
    ).toEqual(["during"]);
  });

  test("the last own-start before it, only when it began with one", () => {
    const calls = [
      { id: "first", name: "own-start", startTime: at("09:50") },
      { id: "last", name: "own-start", startTime: at("09:59") },
      { id: "next", name: "own-start", startTime: at("10:50") },
    ];
    expect(found({ own: true }, calls)).toEqual(["last"]);
    expect(found({ own: false }, calls)).toEqual([]);
  });
});

test("callTotals counts failed calls, and an unpriced list has no cost", () => {
  expect(
    callTotals([
      devCall({ id: "a", cost: 0.5 }),
      devCall({ id: "b", cost: 0.25 }),
      devCall({ id: "c", level: "ERROR" }),
    ]),
  ).toEqual({ calls: 3, failed: 1, cost: 0.75 });
  expect(callTotals([]).cost).toBeNull();
});
