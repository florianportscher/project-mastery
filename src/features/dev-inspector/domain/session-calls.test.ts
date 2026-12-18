import { describe, expect, test } from "vitest";
import { sessionCallTotals } from "@/features/dev-inspector/domain/session-calls";
import type { DevCall } from "@/features/dev-inspector/types";

const call = (id: string, refs: string[], cost: number | null): DevCall => ({
  id,
  name: "x",
  model: null,
  startTime: "2026-12-01T10:00:00Z",
  endTime: null,
  level: id === "bad" ? "ERROR" : "DEFAULT",
  statusMessage: null,
  inputTokens: 0,
  outputTokens: 0,
  cost,
  materialId: null,
  unitKey: null,
  inSession: true,
  refs,
});

describe("sessionCallTotals", () => {
  test("counts calls naming the session, its chapter or a task", () => {
    const totals = sessionCallTotals(
      [
        { id: "s1", chapterId: "c1", taskIds: ["t1"] },
        { id: "s2", chapterId: null, taskIds: [] },
      ],
      [
        call("a", ["s1"], 0.5),
        call("b", ["c1"], 0.25),
        call("bad", ["t1"], null),
        call("d", ["other"], 1),
      ],
    );
    expect(totals.get("s1")).toEqual({ calls: 3, failed: 1, cost: 0.75 });
    expect(totals.get("s2")).toEqual({ calls: 0, failed: 0, cost: null });
  });
});
