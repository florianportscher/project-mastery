import "server-only";
import { createHash } from "node:crypto";
import type { StepResult, streamText, ToolSet } from "ai";
import type { Json } from "@/lib/supabase/database.types";

export type StreamCall = Parameters<typeof streamText>[0] & { model: string };

type JsonObject = { [key: string]: Json | undefined };

/**
 * A provider's own encrypted copy of the reasoning. Nobody can read it, and
 * it was most of what the tutoring lab's saved calls weighed.
 */
const UNREADABLE_KEYS = new Set(["reasoningEncryptedContent"]);

/**
 * `value` as JSON to store: a file's bytes become their size and hash, and
 * what cannot be read or stored is left out.
 */
function storable(value: unknown): Json | undefined {
  if (value === null || typeof value === "string") return value;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value instanceof Uint8Array) {
    return {
      bytes: value.byteLength,
      sha256: createHash("sha256").update(value).digest("hex"),
    };
  }
  if (value instanceof Date || value instanceof URL) return value.toString();
  if (Array.isArray(value)) return value.map((item) => storable(item) ?? null);
  if (typeof value !== "object") return undefined;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !UNREADABLE_KEYS.has(key))
      .map(([key, item]) => [key, storable(item)]),
  );
}

/** Everything a call sends that shapes the answer. */
export async function requestContents(call: StreamCall): Promise<JsonObject> {
  const format = await call.output?.responseFormat;
  const tools = Object.entries(call.tools ?? {}).map(([name, tool]) => ({
    name,
    description: tool.description,
  }));
  return {
    instructions: storable(call.instructions),
    prompt: storable(call.prompt),
    messages: storable(call.messages),
    outputSchema: format?.type === "json" ? storable(format.schema) : undefined,
    tools: tools.length > 0 ? storable(tools) : undefined,
    maxOutputTokens: call.maxOutputTokens,
  };
}

/** What a call answered, step by step: text, reasoning, tool calls, results. */
export function responseContents<TOOLS extends ToolSet>(
  steps: readonly StepResult<TOOLS>[],
): JsonObject {
  return {
    steps: steps.map((step) => ({
      content: storable(step.content),
      finishReason: step.finishReason,
    })),
  };
}

/** The cost AI Gateway reports with an answer, if it does for every step. */
export function gatewayCostUsd<TOOLS extends ToolSet>(
  steps: readonly StepResult<TOOLS>[],
): number | undefined {
  let total = 0;
  for (const { providerMetadata } of steps) {
    const cost = providerMetadata?.gateway?.cost;
    const amount = typeof cost === "string" ? Number(cost) : cost;
    if (typeof amount !== "number" || !Number.isFinite(amount))
      return undefined;
    total += amount;
  }
  return total;
}
