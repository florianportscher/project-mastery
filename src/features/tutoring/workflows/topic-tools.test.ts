// @vitest-environment node
import type { StepResult, ToolSet } from "ai";
import { expect, test, vi } from "vitest";
import { toolResults } from "./topic-tools";

vi.mock("server-only", () => ({}));
const runPython = vi.hoisted(() => vi.fn());
vi.mock("@/lib/python/run-python", () => ({
  runPython,
  PYTHON_LIMIT_MS: 50_000,
}));

test("Python runs only while the step has time for it, and every call gets a result", async () => {
  vi.useFakeTimers();
  // Each run takes as long as one can.
  runPython.mockImplementation(async () => {
    vi.advanceTimersByTime(50_000);
    return { ok: true, text: "4" };
  });
  const toolCalls = Array.from({ length: 8 }, (_, n) => ({
    toolCallId: `call-${n}`,
    toolName: "python",
    input: { code: "print(4)" },
  }));
  const startedAt = Date.now();
  // The model's call took its longest time.
  vi.advanceTimersByTime(170_000);

  const results = await toolResults(
    { toolCalls, response: { messages: [] } } as unknown as StepResult<ToolSet>,
    async () => [],
    startedAt,
  );

  expect(Date.now() - startedAt).toBeLessThan(290_000);
  expect(results).toHaveLength(8);
  expect(results[0]!.output.value).toBe("4");
  expect(results[7]!.output.value).toMatch(/^Not run/);
  vi.useRealTimers();
});
