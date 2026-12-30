import "server-only";
import { getAiEnv } from "./env";
import { routeToMockModels } from "./mock-provider";

/** The model of every call, resolved through AI Gateway. */
export const MODEL = "meta/muse-ember-1.1";

/**
 * The kinds of AI work (ADR 0005). Feature code asks for a task through
 * `aiTask`, never for a model id. A new kind of work is a new task here, so
 * its spend, its settings and its mock are its own.
 */
export const AI_TASKS = [
  /** Vision: page images of a Material to labeled markdown units. */
  "ingest",
  /** The text of some pages to a list of their sections, tasks and facts. */
  "outline",
  /** The sections of a part of the Course to topics. */
  "map_part",
  /** The topics of all parts to one order. */
  "map_join",
  /** The topic that each question of the tasks tests. */
  "map_tasks",
  /** Places for sections, and new topics for questions, that no topic took. */
  "map_gaps",
  /** One reply of the tutor while the Student plans their Course. */
  "briefing",
] as const;

export type AiTask = (typeof AI_TASKS)[number];

/**
 * Retries per call for retryable errors such as `429` from rate limits. The
 * AI SDK backs off exponentially and honors `retry-after`.
 */
const AI_MAX_RETRIES = 3;

/**
 * Call settings for one AI task: model, retries and Gateway tags. Spread it
 * into every AI SDK call so each call is configured the same way:
 *
 *   streamText({ ...aiTask("ingest"), instructions, messages })
 */
export function aiTask(task: AiTask) {
  if (getAiEnv().AI_PROVIDER === "mock") routeToMockModels();
  return {
    model: MODEL,
    maxRetries: AI_MAX_RETRIES,
    providerOptions: {
      gateway: {
        // Groups the Gateway's spend reports by task.
        tags: [`task:${task}`],
        // Only providers that keep nothing of what they are sent. A call is
        // refused when there is none, or when the credit is only the free one.
        zeroDataRetention: true,
      },
    },
  };
}
