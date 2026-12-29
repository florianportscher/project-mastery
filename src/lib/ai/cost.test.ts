// @vitest-environment node
import { describe, expect, test } from "vitest";
import { costText, costUsd, estimatedUsage, tokenUsage } from "./cost";

test.each([
  [0, "$0"],
  [0.00009, "<$0.0001"],
  [0.0001, "$0.0001"],
  [0.00994, "$0.0099"],
  [0.01, "$0.01"],
  [0.015, "$0.01"],
  [0.5, "$0.50"],
  [12.3, "$12.30"],
])("costText(%f) is %s", (cost, text) => {
  expect(costText(cost)).toBe(text);
});

describe("costUsd", () => {
  test("prices input, cached input and output tokens per million", () => {
    // Muse Ember 1.1: $0.07 input, $0.002 cached input, $0.35 output.
    // 600k × 0.07 + 400k × 0.002 + 100k × 0.35 = 0.042 + 0.0008 + 0.035
    const cost = costUsd("meta/muse-ember-1.1", {
      inputTokens: 1_000_000,
      cachedInputTokens: 400_000,
      outputTokens: 100_000,
    });

    expect(cost).toBeCloseTo(0.0778, 10);
  });

  test("a call without cached tokens costs input plus output", () => {
    // 200,000 × $0.07 + 100,000 × $0.35 per million.
    const cost = costUsd("meta/muse-ember-1.1", {
      inputTokens: 200_000,
      cachedInputTokens: 0,
      outputTokens: 100_000,
    });

    expect(cost).toBeCloseTo(0.049, 10);
  });

  test("refuses a model without a price", () => {
    expect(() =>
      costUsd("acme/unpriced", {
        inputTokens: 1,
        cachedInputTokens: 0,
        outputTokens: 1,
      }),
    ).toThrow(/acme\/unpriced/);
  });
});

describe("tokenUsage", () => {
  test("reads the token counts from AI SDK usage", () => {
    expect(
      tokenUsage({
        inputTokens: 120,
        inputTokenDetails: {
          noCacheTokens: 20,
          cacheReadTokens: 100,
          cacheWriteTokens: undefined,
        },
        outputTokens: 30,
        outputTokenDetails: { textTokens: 10, reasoningTokens: 20 },
      }),
    ).toEqual({
      inputTokens: 120,
      cachedInputTokens: 100,
      outputTokens: 30,
      reasoningTokens: 20,
    });
  });

  test("counts missing values as zero", () => {
    expect(
      tokenUsage({
        inputTokens: undefined,
        inputTokenDetails: {
          noCacheTokens: undefined,
          cacheReadTokens: undefined,
          cacheWriteTokens: undefined,
        },
        outputTokens: undefined,
        outputTokenDetails: {
          textTokens: undefined,
          reasoningTokens: undefined,
        },
      }),
    ).toEqual({
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
    });
  });
});

describe("estimatedUsage", () => {
  test("estimates an aborted call at about four characters per token", () => {
    expect(
      estimatedUsage({ input: "a".repeat(4_000), output: "b".repeat(400) }),
    ).toEqual({
      inputTokens: 1_000,
      cachedInputTokens: 0,
      outputTokens: 100,
      reasoningTokens: 0,
    });
  });

  test("counts about 260 tokens per PDF page, at about 50 KB per page", () => {
    const usage = estimatedUsage({
      input: "",
      output: "",
      files: [
        { mediaType: "application/pdf", sizeBytes: 500_000 },
        // A tiny PDF still has a page.
        { mediaType: "application/pdf", sizeBytes: 1_000 },
      ],
    });

    expect(usage.inputTokens).toBe(10 * 260 + 260);
  });

  test("counts a fixed 1,120 tokens per image, whatever its size", () => {
    const usage = estimatedUsage({
      input: "abcd",
      output: "",
      files: [
        { mediaType: "image/png", sizeBytes: 3_000_000 },
        { mediaType: "image/jpeg", sizeBytes: 20_000 },
      ],
    });

    expect(usage.inputTokens).toBe(1 + 2 * 1_120);
  });

  test("rounds a partial token up", () => {
    expect(estimatedUsage({ input: "hello", output: "" })).toEqual({
      inputTokens: 2,
      cachedInputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
    });
  });
});
