import "server-only";
import { LangfuseClient } from "@langfuse/client";
import { getTracingEnvironment, isLangfuseConfigured } from "./env";

/**
 * One traced model call as Langfuse stores it (`GET
 * /api/public/v2/observations`). Trace metadata set with
 * `withTraceAttributes` lands in `metadata` under its own key; the trace
 * name under `attributes.langfuse.trace.name`
 * (docs/agents/notes/langfuse.md).
 */
export type TracedCall = {
  id: string;
  name: string;
  model: string | null;
  startTime: string;
  endTime: string | null;
  /** `ERROR` for a failed call. */
  level: string;
  statusMessage: string | null;
  inputTokens: number;
  /** Input tokens read from the cache, not counted in `inputTokens`. */
  cachedTokens: number;
  /** All output, reasoning included. */
  outputTokens: number;
  /** Null when the model reported none. */
  reasoningTokens: number | null;
  /** In USD; null when Langfuse knows no price. */
  cost: number | null;
  inputCost: number | null;
  outputCost: number | null;
  /** The call's string metadata, such as `courseId`. */
  metadata: Record<string, string>;
};

export type TracedCallDetail = TracedCall & { input: unknown; output: unknown };

/** A list of traced calls; `truncated` when older calls were left out. */
export type TracedCalls = { calls: TracedCall[]; truncated: boolean };

const PAGE_SIZE = 1000;
const MAX_PAGES = 10;
/** Calls read with input and output in one request. */
const DETAIL_BATCH = 25;
const LIST_FIELDS = "core,basic,usage,model,metadata";

type Observation = Awaited<
  ReturnType<LangfuseClient["api"]["observations"]["getMany"]>
>["data"][number];

/**
 * The calls of this deployment's tracing environment whose trace metadata
 * `key` is `value`, oldest first, without input or output. Null when no
 * Langfuse keys are set. At most MAX_PAGES pages of PAGE_SIZE calls, the
 * newest ones.
 *
 * Tool spans are left out, and so is an `embedMany` span that wraps the
 * embedding span of its provider call, so each model call is listed once.
 */
export async function listTracedCalls(
  key: string,
  value: string,
): Promise<TracedCalls | null> {
  if (!isLangfuseConfigured()) return null;
  const client = new LangfuseClient();
  const filter = JSON.stringify([
    {
      type: "stringOptions",
      column: "environment",
      operator: "any of",
      value: [getTracingEnvironment()],
    },
    {
      type: "stringOptions",
      column: "type",
      operator: "any of",
      value: ["GENERATION", "EMBEDDING"],
    },
    { type: "stringObject", column: "metadata", key, operator: "=", value },
  ]);
  const observations: Observation[] = [];
  let cursor: string | undefined;
  let truncated = false;
  for (let page = 0; ; page++) {
    if (page === MAX_PAGES) {
      truncated = true;
      break;
    }
    const response = await client.api.observations.getMany({
      fields: LIST_FIELDS,
      limit: PAGE_SIZE,
      filter,
      ...(cursor && { cursor }),
    });
    observations.push(...response.data);
    cursor = response.meta.cursor ?? undefined;
    if (!cursor || response.data.length < PAGE_SIZE) break;
  }
  const parents = new Set(
    observations.map((observation) => observation.parentObservationId),
  );
  const calls = observations
    .filter((observation) => !parents.has(observation.id))
    .map(toCall)
    .toSorted((a, b) => a.startTime.localeCompare(b.startTime));
  return { calls, truncated };
}

/** One call with its input and output; null when unknown or no keys are set. */
export async function getTracedCall(
  id: string,
): Promise<TracedCallDetail | null> {
  return (await getTracedCalls([id]))[0] ?? null;
}

/**
 * These calls with their inputs and outputs, oldest first. Unknown ids are
 * left out; none are found when no Langfuse keys are set.
 */
export async function getTracedCalls(
  ids: readonly string[],
): Promise<TracedCallDetail[]> {
  if (!isLangfuseConfigured() || ids.length === 0) return [];
  const client = new LangfuseClient();
  const batches = Array.from(
    { length: Math.ceil(ids.length / DETAIL_BATCH) },
    (_, i) => ids.slice(i * DETAIL_BATCH, (i + 1) * DETAIL_BATCH),
  );
  const responses = await Promise.all(
    batches.map((batch) =>
      client.api.observations.getMany({
        fields: `${LIST_FIELDS},io`,
        limit: batch.length,
        filter: JSON.stringify([
          {
            type: "stringOptions",
            column: "id",
            operator: "any of",
            value: batch,
          },
        ]),
      }),
    ),
  );
  return responses
    .flatMap((response) => response.data)
    .map((observation) => ({
      ...toCall(observation),
      input: observation.input,
      output: observation.output,
    }))
    .toSorted((a, b) => a.startTime.localeCompare(b.startTime));
}

/**
 * A link to an image a traced input holds, valid for about an hour. Langfuse
 * stores images apart and leaves `@@@langfuseMedia:…|id=<mediaId>|…@@@` in
 * the input.
 */
export async function getTracedMediaUrl(mediaId: string): Promise<string> {
  return (await new LangfuseClient().api.media.get(mediaId)).url;
}

function toCall(observation: Observation): TracedCall {
  const raw = observation.metadata ?? {};
  const metadata = Object.fromEntries(
    Object.entries(raw).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
  return {
    id: observation.id,
    name: metadata["attributes.langfuse.trace.name"] ?? observation.name ?? "",
    model: observation.model ?? null,
    startTime: observation.startTime,
    endTime: observation.endTime,
    level: observation.level ?? "DEFAULT",
    statusMessage: observation.statusMessage || null,
    inputTokens: observation.usageDetails?.input ?? 0,
    cachedTokens: observation.usageDetails?.input_cached_tokens ?? 0,
    outputTokens: observation.usageDetails?.output ?? 0,
    reasoningTokens: observation.usageDetails?.output_reasoning_tokens ?? null,
    cost: observation.totalCost ?? null,
    inputCost: observation.costDetails?.input ?? null,
    outputCost: observation.costDetails?.output ?? null,
    metadata,
  };
}
