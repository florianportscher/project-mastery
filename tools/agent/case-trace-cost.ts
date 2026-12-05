import type { ArchivedCall } from "./archive-bundle";

/**
 * Where a call's cost comes from, for `case trace`. AI Gateway bills a call's
 * input and output as one number each; the parts of the input (system prompt,
 * tool definitions, repeated history, the new messages) are estimated from
 * their share of the input's characters, with the cached tokens counted from
 * the front of the prompt, as prefix caching reads them. Reasoning tokens are
 * the recorded count when the call has one (`output_reasoning_tokens`), else
 * the output tokens the visible answer does not account for.
 */

/** Average characters per token used to estimate the visible answer's tokens. */
export const CHARS_PER_TOKEN = 3.5;

export const CATEGORIES = [
  "system prompt",
  "tool definitions",
  "history (repeated)",
  "tutor context",
  "Student message",
  "tool results",
  "answer text and tool calls",
  "reasoning",
] as const;
export type Category = (typeof CATEGORIES)[number];

export type Segment = {
  category: Category;
  chars: number;
  tokens: number;
  cachedTokens: number;
  cost: number;
};

export type CallCost = {
  input: number;
  output: number;
  total: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  /** Whether `reasoningTokens` is the recorded count, not an estimate. */
  reasoningRecorded: boolean;
  segments: Segment[];
  seconds?: number;
  firstTokenSeconds?: number;
  finish?: string;
};

type Usage = {
  input?: number;
  input_cached_tokens?: number;
  output?: number;
  output_reasoning_tokens?: number;
};

const parse = (value: unknown): unknown => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

const numberOr = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

/** The billed input and output cost of a call, as AI Gateway reported it. */
function billed(c: ArchivedCall): { input: number; output: number } {
  const details = parse(
    c.metadata?.["attributes.langfuse.observation.cost_details"],
  ) as { input?: unknown; output?: unknown } | undefined;
  const total = c.cost ?? 0;
  const input = numberOr(details?.input, NaN);
  const output = numberOr(details?.output, NaN);
  if (Number.isFinite(input) && Number.isFinite(output))
    return { input, output };
  return { input: total, output: 0 };
}

const usageOf = (c: ArchivedCall) => c.usage as Usage;

/**
 * Per model, the price of a fresh and of a cached input token, fitted to the
 * billed input costs of the calls (least squares over fresh and cached
 * tokens). Without calls that read the cache, a cached token is taken as a
 * tenth of a fresh one; it then changes little.
 */
export function inputRates(
  calls: ArchivedCall[],
): Map<string, { fresh: number; cached: number }> {
  const byModel = new Map<string, ArchivedCall[]>();
  for (const c of calls) {
    const key = c.model ?? "?";
    byModel.set(key, [...(byModel.get(key) ?? []), c]);
  }
  const rates = new Map<string, { fresh: number; cached: number }>();
  for (const [model, group] of byModel) {
    let ff = 0;
    let fc = 0;
    let cc = 0;
    let fy = 0;
    let cy = 0;
    for (const c of group) {
      const f = usageOf(c).input ?? 0;
      const k = usageOf(c).input_cached_tokens ?? 0;
      const y = billed(c).input;
      ff += f * f;
      fc += f * k;
      cc += k * k;
      fy += f * y;
      cy += k * y;
    }
    const det = ff * cc - fc * fc;
    let fresh = det > 1e-9 * ff * cc ? (fy * cc - cy * fc) / det : 0;
    let cached = det > 1e-9 * ff * cc ? (cy * ff - fy * fc) / det : 0;
    if (!(fresh > 0) || cached < 0) {
      fresh = ff > 0 ? fy / ff : 0;
      cached = fresh / 10;
    }
    rates.set(model, { fresh, cached });
  }
  return rates;
}

/**
 * A call's cost split into the parts of its input, in prompt order, and its
 * output, given each part's characters.
 */
export function callCost(
  c: ArchivedCall,
  parts: Array<{ category: Category; chars: number }>,
  visibleChars: number,
  rates: { fresh: number; cached: number } | undefined,
): CallCost {
  const usage = usageOf(c);
  const fresh = usage.input ?? 0;
  const cachedTokens = usage.input_cached_tokens ?? 0;
  const inputTokens = fresh + cachedTokens;
  const outputTokens = usage.output ?? 0;
  const cost = billed(c);
  const totalChars = parts.reduce((sum, p) => sum + p.chars, 0) || 1;
  let cacheLeft = cachedTokens;
  const segments: Segment[] = parts.map((p) => {
    const tokens = (inputTokens * p.chars) / totalChars;
    const cachedHere = Math.min(tokens, cacheLeft);
    cacheLeft -= cachedHere;
    const raw =
      (tokens - cachedHere) * (rates?.fresh ?? 0) +
      cachedHere * (rates?.cached ?? 0);
    return { ...p, tokens, cachedTokens: cachedHere, cost: raw };
  });
  const rawInput = segments.reduce((sum, s) => sum + s.cost, 0);
  for (const s of segments)
    s.cost =
      rawInput > 0
        ? (s.cost * cost.input) / rawInput
        : (cost.input * s.chars) / totalChars;
  const recorded = usage.output_reasoning_tokens;
  const reasoningTokens =
    typeof recorded === "number"
      ? recorded
      : Math.max(0, outputTokens - visibleChars / CHARS_PER_TOKEN);
  const visibleTokens = Math.max(0, outputTokens - reasoningTokens);
  const share = (n: number) =>
    outputTokens > 0 ? (cost.output * n) / outputTokens : 0;
  segments.push(
    {
      category: "answer text and tool calls",
      chars: visibleChars,
      tokens: visibleTokens,
      cachedTokens: 0,
      cost: share(visibleTokens),
    },
    {
      category: "reasoning",
      chars: 0,
      tokens: reasoningTokens,
      cachedTokens: 0,
      cost: share(reasoningTokens),
    },
  );
  const meta = (key: string) => parse(c.metadata?.[`attributes.${key}`]);
  const finish = meta("gen_ai.response.finish_reasons");
  return {
    input: cost.input,
    output: cost.output,
    total: cost.input + cost.output,
    inputTokens,
    cachedTokens,
    outputTokens,
    reasoningTokens,
    reasoningRecorded: typeof recorded === "number",
    segments,
    seconds:
      numberOr(meta("gen_ai.client.operation.duration"), NaN) || undefined,
    firstTokenSeconds:
      numberOr(meta("gen_ai.client.operation.time_to_first_chunk"), NaN) ||
      undefined,
    finish: Array.isArray(finish) ? finish.join(", ") : undefined,
  };
}

/** The segments of several calls added up per category, in category order. */
export function sumSegments(costs: CallCost[]): Segment[] {
  return CATEGORIES.map((category) => {
    const all = costs.flatMap((c) =>
      c.segments.filter((s) => s.category === category),
    );
    return {
      category,
      chars: all.reduce((sum, s) => sum + s.chars, 0),
      tokens: all.reduce((sum, s) => sum + s.tokens, 0),
      cachedTokens: all.reduce((sum, s) => sum + s.cachedTokens, 0),
      cost: all.reduce((sum, s) => sum + s.cost, 0),
    };
  }).filter((s) => s.tokens > 0 || s.cost > 0);
}
