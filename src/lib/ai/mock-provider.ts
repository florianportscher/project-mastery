import "server-only";
import { simulateReadableStream, type JSONSchema7 } from "ai";
import { getAiEnv } from "./env";
import { mockAnswer, mockPython } from "./mock-answers";
import { assertStrictOutputSchema } from "./strict-schema";

/**
 * Deterministic models for AI_PROVIDER=mock, so end-to-end tests run the real
 * app without model calls (ADR 0006). Every model id answers, whatever the
 * task: a language model replies to the last user message, streamed word by
 * word slowly enough that a test can stop it mid-reply. Unlike the helpers in
 * `testing.ts`, this runs in the production build and does not use Vitest.
 */

/** Delay between streamed words, a reply takes a few seconds in total. */
const WORD_DELAY_MS = 75;

/** Usage the mock reports, so cost recording sees real numbers. */
const usage = {
  inputTokens: {
    total: 10,
    noCache: 10,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 20, text: 20, reasoning: undefined },
};

const finishReason = { unified: "stop" as const, raw: undefined };
const toolCallsReason = { unified: "tool-calls" as const, raw: undefined };

type Prompt = ReadonlyArray<{ role: string; content: unknown }>;

type Part = {
  type: string;
  text?: string;
  filename?: string;
  mediaType?: string;
};

function lastUserParts(prompt: Prompt): Part[] {
  const message = prompt.findLast((m) => m.role === "user");
  if (!message) return [];
  if (typeof message.content === "string") {
    return [{ type: "text", text: message.content }];
  }
  return Array.isArray(message.content) ? (message.content as Part[]) : [];
}

const MOCK_REPLY_START = 'Mock reply to "';

/**
 * The reply to a prompt: names the question and the files sent with it, so
 * tests can tell replies apart and see what reached the AI.
 */
export function mockReply(prompt: Prompt): string {
  const parts = lastUserParts(prompt);
  const text = parts
    .filter((part) => part.type === "text")
    .map((part) => part.text ?? "")
    .join(" ");
  const files = parts
    .filter((part) => part.type === "file")
    .map((part) => `${part.filename ?? "file"} (${part.mediaType})`);
  const attached = files.length > 0 ? ` Attached: ${files.join(", ")}.` : "";
  return `${MOCK_REPLY_START}${text}".${attached} This is a deterministic answer from the mock AI. It streams word by word, slowly enough for an end-to-end test to stop it before it ends, and it never calls a real model.`;
}

/**
 * The tool call a test asks the mock for with a last message
 * `/mock <tool> <input as JSON>`, if the call offers that tool. Its result
 * is then the last message, which the mock answers with its usual reply.
 */
function mockToolCall(
  prompt: Prompt,
  tools: OfferedTools,
  providerOptions: unknown,
) {
  if (prompt.at(-1)?.role !== "user") return null;
  const code = mockPython(providerOptions);
  if (code) {
    return {
      type: "tool-call" as const,
      toolCallId: `mock-${prompt.length}`,
      toolName: "python",
      input: JSON.stringify({ code }),
    };
  }
  const text = lastUserParts(prompt)
    .map((part) => part.text ?? "")
    .join(" ");
  const [, toolName, input] = text.match(/^\/mock (\w+) ([^]+)$/) ?? [];
  if (!toolName || !input) return null;
  if (!tools?.some(({ name }) => name === toolName)) return null;
  return {
    type: "tool-call" as const,
    toolCallId: `mock-${prompt.length}`,
    toolName,
    input,
  };
}

type OfferedTools = ReadonlyArray<{ name: string }> | undefined;

/** The text of every string in a mock object: inline math, so it renders. */
const MOCK_OBJECT_TEXT =
  "Mock text from the mock AI, with a formula: $a^2 + b^2 = c^2$.";

type SchemaDefinition = JSONSchema7 | boolean;

/**
 * A deterministic value that fits a JSON schema, for structured output
 * (`Output.object`): required properties only, one item per array (every
 * value for an array of enum values), the first enum value, null where null
 * is allowed, and strings with a formula.
 */
function mockObject(definition: SchemaDefinition | undefined): unknown {
  const schema = typeof definition === "object" ? definition : {};
  const options = schema.anyOf ?? schema.oneOf;
  if (options) {
    const isNull = (option: SchemaDefinition) =>
      typeof option === "object" && option.type === "null";
    return options.some(isNull) ? null : mockObject(options[0]);
  }
  if (schema.enum) return schema.enum[0];
  const types = [schema.type ?? "object"].flat();
  if (types.includes("null")) return null;
  switch (types[0]) {
    case "object":
      return Object.fromEntries(
        (schema.required ?? []).map((key) => [
          key,
          mockObject(schema.properties?.[key]),
        ]),
      );
    case "array": {
      const items = [schema.items].flat()[0];
      // Every value of an enum, such as ids a prompt offers, so a caller that
      // must see each id once gets a valid answer.
      if (typeof items === "object" && items.enum) return [...items.enum];
      return [mockObject(items)];
    }
    case "string":
      return MOCK_OBJECT_TEXT;
    case "number":
    case "integer":
      return 1;
    case "boolean":
      return false;
    default:
      return null;
  }
}

type ResponseFormat =
  { type: "text" } | { type: "json"; schema?: JSONSchema7 } | undefined;

/** How long a `timeout` fault holds a call before it fails. */
const TIMEOUT_MS = 30_000;

/**
 * The failure every mock call shows while MOCK_AI_FAULT names one (set by
 * `agent up --mock-fault`; never in tests or e2e), so a developer can see
 * the app's error states.
 */
function mockFault() {
  return getAiEnv().MOCK_AI_FAULT;
}

/** Applies `error` and `timeout`: throws, the latter after a wait. */
async function failCall(signal?: AbortSignal) {
  const fault = mockFault();
  if (fault === "timeout") {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, TIMEOUT_MS);
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        resolve();
      });
    });
    throw new Error("Mock AI fault: the call timed out.");
  }
  if (fault === "error") throw new Error("Mock AI fault: the call failed.");
}

/** The text a mock call answers: JSON for structured output, else a reply. */
function mockText(
  prompt: Prompt,
  responseFormat: ResponseFormat,
  providerOptions: unknown,
): string {
  const fault = mockFault();
  if (fault === "empty") return "";
  if (fault === "malformed") {
    // Half a JSON string is no reply: a text call fails like `error`.
    if (responseFormat?.type !== "json")
      throw new Error("Mock AI fault: the call failed.");
    return '{"mock": [';
  }
  const sent = lastUserParts(prompt)
    .map(({ text }) => text ?? "")
    .join(" ");
  const answer = mockAnswer(providerOptions, sent);
  if (responseFormat?.type === "json") {
    assertStrictOutputSchema(responseFormat);
    return answer ?? JSON.stringify(mockObject(responseFormat.schema));
  }
  return answer ?? mockReply(prompt);
}

function languageModel(modelId: string) {
  return {
    specificationVersion: "v4" as const,
    provider: "mock",
    modelId,
    supportedUrls: {},
    doGenerate: async ({
      prompt,
      responseFormat,
      tools,
      providerOptions,
      abortSignal,
    }: {
      prompt: Prompt;
      responseFormat?: ResponseFormat;
      tools?: OfferedTools;
      providerOptions?: unknown;
      abortSignal?: AbortSignal;
    }) => {
      await failCall(abortSignal);
      const toolCall = mockToolCall(prompt, tools, providerOptions);
      if (toolCall) {
        return {
          content: [toolCall],
          finishReason: toolCallsReason,
          usage,
          warnings: [],
        };
      }
      return {
        content: [
          {
            type: "text" as const,
            text: mockText(prompt, responseFormat, providerOptions),
          },
        ],
        finishReason,
        usage,
        warnings: [],
      };
    },
    doStream: async ({
      prompt,
      responseFormat,
      tools,
      providerOptions,
      abortSignal,
    }: {
      prompt: Prompt;
      responseFormat?: ResponseFormat;
      tools?: OfferedTools;
      providerOptions?: unknown;
      abortSignal?: AbortSignal;
    }) => {
      await failCall(abortSignal);
      const toolCall = mockToolCall(prompt, tools, providerOptions);
      if (toolCall) {
        return {
          stream: simulateReadableStream({
            chunks: [
              { type: "stream-start" as const, warnings: [] },
              toolCall,
              { type: "finish" as const, finishReason: toolCallsReason, usage },
            ],
          }),
        };
      }
      return {
        stream: simulateReadableStream({
          initialDelayInMs: null,
          // Structured output streams at once: no Student watches it.
          chunkDelayInMs:
            responseFormat?.type === "json" ? null : WORD_DELAY_MS,
          chunks: [
            { type: "stream-start" as const, warnings: [] },
            { type: "text-start" as const, id: "text-1" },
            ...mockText(prompt, responseFormat, providerOptions)
              .split(/(?<= )/)
              .map((delta) => ({
                type: "text-delta" as const,
                id: "text-1",
                delta,
              })),
            { type: "text-end" as const, id: "text-1" },
            { type: "finish" as const, finishReason, usage },
          ],
        }),
      };
    },
  };
}

/** What the mock hears in every recording. */
const MOCK_SPEECH = "Mock speech: the sum is right.";

function transcriptionModel(modelId: string) {
  return {
    specificationVersion: "v4" as const,
    provider: "mock",
    modelId,
    doGenerate: async ({ abortSignal }: { abortSignal?: AbortSignal }) => {
      await failCall(abortSignal);
      return {
        text: mockFault() === "empty" ? "" : MOCK_SPEECH,
        segments: [],
        language: "en",
        durationInSeconds: 5,
        warnings: [],
        response: { timestamp: new Date(), modelId },
      };
    },
  };
}

function unsupported(kind: string) {
  return (modelId: string): never => {
    throw new Error(`AI_PROVIDER=mock has no ${kind} model ("${modelId}").`);
  };
}

export function routeToMockModels() {
  globalThis.AI_SDK_DEFAULT_PROVIDER ??= {
    specificationVersion: "v4",
    languageModel,
    embeddingModel: unsupported("embedding"),
    imageModel: unsupported("image"),
    transcriptionModel,
  };
}
