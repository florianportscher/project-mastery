import { expect, test } from "vitest";
import {
  costLine,
  costLines,
  exactCostText,
  gatewayCostText,
} from "@/features/developer/domain/costs";
import type { CallRecord } from "@/features/developer/types";

const call = (over: Partial<CallRecord>): CallRecord => ({
  id: "c",
  task: "ingest",
  modelId: "meta/muse-ember-1.1",
  runId: null,
  courseId: null,
  effort: null,
  promptVersion: null,
  appCommit: null,
  inputTokens: 100,
  cachedInputTokens: 40,
  outputTokens: 10,
  reasoningTokens: 5,
  costUsd: 0.01,
  gatewayCostUsd: null,
  estimated: false,
  finishReason: "stop",
  failure: null,
  startedAt: "2026-12-29T10:00:00Z",
  finishedAt: "2026-12-29T10:00:01Z",
  ...over,
});

test("compares the Gateway's cost with ours for the same calls only", () => {
  const line = costLine("all", [
    call({ costUsd: 0.02, gatewayCostUsd: 0.016 }),
    call({ costUsd: 5, failure: "Error: refused" }),
  ]);

  expect(line).toMatchObject({ calls: 2, failed: 1, inputTokens: 200 });
  expect(line.costUsd).toBeCloseTo(5.02);
  expect(gatewayCostText(line)).toBe(
    "$0.0160 for 1 of 2 calls (ours is 25% higher)",
  );
});

test("says when the Gateway reported nothing, the same, or no charge", () => {
  const text = (costUsd: number, gatewayCostUsd: number | null) =>
    gatewayCostText(costLine("one", [call({ costUsd, gatewayCostUsd })]));

  expect(text(0.01, null)).toBe("not reported");
  expect(text(0.01, 0.01)).toBe("$0.0100 (same as ours)");
  expect(text(0.01, 0)).toBe("$0 (ours is higher)");
  expect(text(0.009, 0.01)).toBe("$0.0100 (ours is 10% lower)");
});

test("puts the most expensive group first and a total under several", () => {
  const cheap = call({ modelId: "a", costUsd: 0.01 });
  const dear = call({ modelId: "b", costUsd: 1 });

  expect(
    costLines([cheap, dear, cheap], (c) => c.modelId).map((l) => [
      l.label,
      l.calls,
    ]),
  ).toEqual([
    ["b", 1],
    ["a", 2],
    ["All calls", 3],
  ]);
  expect(costLines([cheap], (c) => c.modelId)).toHaveLength(1);
});

test("shows a tiny cost instead of nothing", () => {
  expect([0, 0.000011, 0.0123].map(exactCostText)).toEqual([
    "$0",
    "$0.000011",
    "$0.0123",
  ]);
});
