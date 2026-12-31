import {
  MockLanguageModelV4,
  MockProviderV4,
  type MockTranscriptionModelV4,
  simulateReadableStream,
} from "ai/test";
import { onTestFinished, vi } from "vitest";
import { MODEL, TRANSCRIPTION_MODEL, type AiTask } from "./models";
import { assertStrictOutputSchema } from "./strict-schema";

/**
 * Test helpers for AI code. Unit tests and CI never call real models
 * (ADR 0006): `useMockModels` routes every task to a mock.
 * Test files that import server-only modules add `vi.mock("server-only", () => ({}))`.
 */

const usage = {
  inputTokens: {
    total: 10,
    noCache: 10,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 20, text: 20, reasoning: undefined },
};

export function mockTextModel(text: string) {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text }],
      finishReason: { unified: "stop", raw: undefined },
      usage,
      warnings: [],
    }),
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: "text-1" },
          ...text.split(/(?<= )/).map((delta) => ({
            type: "text-delta" as const,
            id: "text-1",
            delta,
          })),
          { type: "text-end", id: "text-1" },
          {
            type: "finish",
            finishReason: { unified: "stop", raw: undefined },
            usage,
          },
        ],
      }),
    }),
  });
}

/**
 * A model that hands each call to the mock of the task named
 * in its gateway tags (`task:<name>`), and fails for a task without one.
 */
function routedByTask(byTask: Map<string, MockLanguageModelV4>) {
  const modelFor = (options: {
    providerOptions?: { gateway?: { tags?: string[] } };
  }) => {
    const task = options.providerOptions?.gateway?.tags
      ?.find((tag) => tag.startsWith("task:"))
      ?.slice("task:".length);
    const model =
      task === undefined ? byTask.values().next().value : byTask.get(task);
    if (!model) {
      throw new Error(`No mock model for task "${task}".`);
    }
    return model;
  };
  return new MockLanguageModelV4({
    modelId: MODEL,
    doGenerate: (options) => {
      assertStrictOutputSchema(options.responseFormat);
      return modelFor(options).doGenerate(options);
    },
    doStream: (options) => {
      assertStrictOutputSchema(options.responseFormat);
      return modelFor(options).doStream(options);
    },
  });
}

type MockModels = { [Task in AiTask]?: MockLanguageModelV4 };

/**
 * Routes the given tasks to mock models for the current test. The model id
 * resolves through the AI SDK's global provider, which this replaces, so any
 * task without a mock fails instead of reaching AI Gateway. A call reaches the
 * mock of its task, which `aiTask` names in the call's gateway tags.
 */
export function useMockModels(models: MockModels) {
  provide({
    languageModels: { [MODEL]: routedByTask(new Map(Object.entries(models))) },
  });
}

/** The same for what writes down speech. */
export function mockTranscription(model: MockTranscriptionModelV4) {
  provide({ transcriptionModels: { [TRANSCRIPTION_MODEL]: model } });
}

function provide(
  models: NonNullable<ConstructorParameters<typeof MockProviderV4>[0]>,
) {
  vi.stubEnv("AI_PROVIDER", "gateway");
  vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");

  const previous = globalThis.AI_SDK_DEFAULT_PROVIDER;
  globalThis.AI_SDK_DEFAULT_PROVIDER = new MockProviderV4(models);
  onTestFinished(() => {
    globalThis.AI_SDK_DEFAULT_PROVIDER = previous;
    vi.unstubAllEnvs();
  });
}
