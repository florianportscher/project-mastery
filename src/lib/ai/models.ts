import "server-only";
import { getAiEnv, type AiEnv } from "./env";
import { routeToMockModels } from "./mock-provider";
import { MODEL_PRICES } from "./prices";

export type TaskConfig = {
  /** Gateway model id (`provider/model`), resolved through AI Gateway. */
  model: string;
  /** Environment variable that overrides `model` without a code change. */
  override: Extract<keyof AiEnv, `AI_MODEL_${string}`>;
};

/**
 * The single per-task model configuration (ADR 0005). Feature code asks for
 * a task through `aiTask`, never for a model id. A new kind of AI work is a
 * new task here, so its model, spend and mock are its own.
 */
export const AI_TASKS = {
  /** Vision: page images of a Material to labeled markdown units. */
  ingest: {
    model: "meta/muse-ember",
    override: "AI_MODEL_INGEST",
  },
} as const satisfies Record<string, TaskConfig>;

export type AiTask = keyof typeof AI_TASKS;

/**
 * Retries per call for retryable errors such as `429` from rate limits. The
 * AI SDK backs off exponentially and honors `retry-after`.
 */
const AI_MAX_RETRIES = 3;

/**
 * The env override of a task's default model. Configured models are checked
 * for prices by a unit test, overrides here, since every call is priced.
 */
function overrideFor(task: AiTask): string | undefined {
  const config = AI_TASKS[task];
  const override = getAiEnv()[config.override];
  if (override !== undefined && !(override in MODEL_PRICES)) {
    throw new Error(
      `${config.override}="${override}" has no price. Add it to MODEL_PRICES in src/lib/ai/prices.ts.`,
    );
  }
  return override;
}

export function modelIdFor(task: AiTask): string {
  return overrideFor(task) ?? AI_TASKS[task].model;
}

/**
 * Call settings for one AI task: model, retries, Gateway tags and
 * telemetry. Spread it into every AI SDK call so each call is configured and
 * traced the same way:
 *
 *   streamText({ ...aiTask("ingest"), instructions, messages })
 */
export function aiTask(task: AiTask) {
  const model = modelIdFor(task);
  if (getAiEnv().AI_PROVIDER === "mock") routeToMockModels();
  return {
    model,
    maxRetries: AI_MAX_RETRIES,
    providerOptions: {
      gateway: {
        // Groups the Gateway's spend reports by task.
        tags: [`task:${task}`],
      },
    },
    // Spans are emitted only when tracing is registered (src/instrumentation.ts).
    telemetry: { functionId: task },
  };
}
