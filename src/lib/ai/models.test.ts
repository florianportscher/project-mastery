// @vitest-environment node
import { generateText, streamText } from "ai";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  onTestFinished,
  test,
  vi,
} from "vitest";
import { AI_TASKS, aiTask, modelIdFor } from "./models";
import { mockTextModel, useMockModels } from "./testing";

vi.mock("server-only", () => ({}));

afterEach(() => {
  vi.unstubAllEnvs();
});

// Each test starts from AI Gateway mode, whatever the developer's shell sets.
beforeEach(() => {
  vi.stubEnv("AI_PROVIDER", undefined);
});

describe("modelIdFor", () => {
  test("uses the configured model for a task", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
    vi.stubEnv("AI_MODEL_INGEST", undefined);

    expect(modelIdFor("ingest")).toBe(AI_TASKS.ingest.model);
  });

  test("lets an environment variable override a task's model", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
    vi.stubEnv("AI_MODEL_INGEST", "openai/gpt-6.2-sol");

    expect(modelIdFor("ingest")).toBe("openai/gpt-6.2-sol");
  });

  test("rejects an override that is not a gateway model id", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
    vi.stubEnv("AI_MODEL_INGEST", "gpt");

    expect(() => modelIdFor("ingest")).toThrow(/AI_MODEL_INGEST/);
  });

  test("treats an empty override as unset", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
    vi.stubEnv("AI_MODEL_INGEST", "");

    expect(modelIdFor("ingest")).toBe(AI_TASKS.ingest.model);
  });

  test.each([" openai/gpt-6.2-sol", "openai/gpt-6.2-sol x"])(
    "rejects an override with junk around the id: %j",
    (id) => {
      vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
      vi.stubEnv("AI_MODEL_INGEST", id);

      expect(() => modelIdFor("ingest")).toThrow(/AI_MODEL_INGEST/);
    },
  );

  test("rejects an override without a price, since every call is priced", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
    vi.stubEnv("AI_MODEL_INGEST", "acme/unpriced");

    expect(() => modelIdFor("ingest")).toThrow(/acme\/unpriced.*price/);
  });

  test("requires an AI Gateway key outside Vercel", () => {
    // Empty, as copied from .env.example.
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", undefined);
    vi.stubEnv("VERCEL", undefined);

    expect(() => modelIdFor("ingest")).toThrow(/AI_GATEWAY_API_KEY/);
  });

  test("accepts OIDC on Vercel without a key", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", undefined);
    vi.stubEnv("VERCEL", "1");

    expect(() => modelIdFor("ingest")).not.toThrow();
  });
});

describe("AI_PROVIDER=mock", () => {
  function stubMockProvider() {
    vi.stubEnv("AI_PROVIDER", "mock");
    vi.stubEnv("AI_GATEWAY_API_KEY", undefined);
    vi.stubEnv("VERCEL", undefined);
    const previous = globalThis.AI_SDK_DEFAULT_PROVIDER;
    globalThis.AI_SDK_DEFAULT_PROVIDER = undefined;
    onTestFinished(() => {
      globalThis.AI_SDK_DEFAULT_PROVIDER = previous;
    });
  }

  test("is refused on Vercel", () => {
    stubMockProvider();
    vi.stubEnv("VERCEL", "1");

    expect(() => modelIdFor("ingest")).toThrow(/AI_PROVIDER/);
  });

  test("streams a deterministic reply without any key", async () => {
    stubMockProvider();

    const result = streamText({ ...aiTask("ingest"), prompt: "What is 2+2?" });
    const deltas: string[] = [];
    for await (const delta of result.textStream) deltas.push(delta);

    expect(deltas.length).toBeGreaterThan(10);
    expect(deltas.join("")).toBe(
      'Mock reply to "What is 2+2?". This is a deterministic answer from the mock AI. It streams word by word, slowly enough for an end-to-end test to stop it before it ends, and it never calls a real model.',
    );
  });

  test("answers generate calls", async () => {
    stubMockProvider();

    const { text } = await generateText({
      ...aiTask("ingest"),
      messages: [
        { role: "user", content: "First question" },
        { role: "assistant", content: "First answer" },
        { role: "user", content: "Second question" },
      ],
    });

    expect(text).toMatch(/^Mock reply to "Second question"\./);
  });
});

describe("aiTask", () => {
  test("configures retries, Gateway tags and telemetry", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");

    expect(aiTask("ingest")).toEqual({
      model: AI_TASKS.ingest.model,
      maxRetries: 3,
      providerOptions: {
        gateway: { tags: ["task:ingest"] },
      },
      telemetry: { functionId: "ingest" },
    });
  });

  // The pattern for testing feature code that calls a model.
  test("runs AI SDK calls against mock models", async () => {
    useMockModels({
      ingest: mockTextModel("PASS"),
    });

    const { text } = await generateText({
      ...aiTask("ingest"),
      prompt: "Grade this.",
    });

    expect(text).toBe("PASS");
  });
});
