import { describe, expect, it } from "vitest";
import { callCost, inputRates } from "./case-trace-cost";

type Call = Parameters<typeof callCost>[0];

const call = (
  input: number,
  cached: number,
  output: number,
  reasoning?: number,
): Call =>
  ({
    id: "x",
    traceName: "chat-reply",
    model: "m",
    startTime: "2026-11-30T13:00:00Z",
    usage: {
      input,
      input_cached_tokens: cached,
      output,
      ...(reasoning === undefined
        ? {}
        : { output_reasoning_tokens: reasoning }),
    },
    // Fresh input $1 and cached $0.1 per million, output $5 per million.
    cost: (input + cached / 10 + output * 5) / 1e6,
    metadata: {
      "attributes.langfuse.observation.cost_details": JSON.stringify({
        input: (input + cached / 10) / 1e6,
        output: (output * 5) / 1e6,
      }),
      "attributes.gen_ai.client.operation.duration": 2.5,
      "attributes.gen_ai.response.finish_reasons": ["tool-calls"],
    },
  }) as unknown as Call;

describe("inputRates", () => {
  it("fits the fresh and the cached price from the billed input", () => {
    const rates = inputRates([call(1000, 0, 0), call(200, 800, 0)]).get("m")!;
    expect(rates.fresh * 1e6).toBeCloseTo(1);
    expect(rates.cached * 1e6).toBeCloseTo(0.1);
  });
});

describe("callCost", () => {
  const c = call(200, 800, 100);
  const rates = inputRates([call(1000, 0, 0), c]).get("m");
  const cost = callCost(
    c,
    [
      { category: "system prompt", chars: 800 },
      { category: "Student message", chars: 200 },
    ],
    70,
    rates,
  );
  const part = (name: string) =>
    cost.segments.find((s) => s.category === name)!;

  it("adds the parts up to the billed cost", () => {
    const sum = cost.segments.reduce((s, x) => s + x.cost, 0);
    expect(sum).toBeCloseTo(cost.total, 12);
  });

  it("counts the cached tokens from the front of the prompt", () => {
    expect(part("system prompt").cachedTokens).toBe(800);
    expect(part("Student message").cachedTokens).toBe(0);
    expect(part("system prompt").cost).toBeLessThan(
      part("Student message").cost,
    );
  });

  it("estimates reasoning from the visible answer, or takes the recorded count", () => {
    expect(cost.reasoningTokens).toBe(80);
    expect(cost.reasoningRecorded).toBe(false);
    const recorded = callCost(call(10, 0, 100, 60), [], 70, rates);
    expect(recorded.reasoningTokens).toBe(60);
    expect(recorded.reasoningRecorded).toBe(true);
  });

  it("reads timing and finish reason", () => {
    expect(cost.seconds).toBe(2.5);
    expect(cost.finish).toBe("tool-calls");
  });
});
