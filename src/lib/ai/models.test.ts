// @vitest-environment node
import { embed, generateText, streamText } from "ai";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  onTestFinished,
  test,
  vi,
} from "vitest";
import { AI_TASKS, aiTask, modelIdFor, textOnlyStep } from "./models";
import { mockEmbeddingModel, mockTextModel, useMockModels } from "./testing";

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
    vi.stubEnv("AI_MODEL_MAP", undefined);

    expect(modelIdFor("map")).toBe(AI_TASKS.map.model);
  });

  test("lets an environment variable override a task's model", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
    vi.stubEnv("AI_MODEL_MAP", "google/gemini-3.8-flash");

    expect(modelIdFor("map")).toBe("google/gemini-3.8-flash");
  });

  test("rejects an override that is not a gateway model id", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
    vi.stubEnv("AI_MODEL_MAP", "gpt");

    expect(() => modelIdFor("map")).toThrow(/AI_MODEL_MAP/);
  });

  test("treats an empty override as unset", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
    vi.stubEnv("AI_MODEL_MAP", "");

    expect(modelIdFor("map")).toBe(AI_TASKS.map.model);
  });

  test.each([" google/gemini-3.8-flash", "google/gemini-3.8-flash x"])(
    "rejects an override with junk around the id: %j",
    (id) => {
      vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
      vi.stubEnv("AI_MODEL_MAP", id);

      expect(() => modelIdFor("map")).toThrow(/AI_MODEL_MAP/);
    },
  );

  test("rejects an override without a price, since every call is priced", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
    vi.stubEnv("AI_MODEL_MAP", "acme/unpriced");

    expect(() => modelIdFor("map")).toThrow(/acme\/unpriced.*price/);
  });

  test("requires an AI Gateway key outside Vercel", () => {
    // Empty, as copied from .env.example.
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", undefined);
    vi.stubEnv("VERCEL", undefined);

    expect(() => modelIdFor("map")).toThrow(/AI_GATEWAY_API_KEY/);
  });

  test("accepts OIDC on Vercel without a key", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", undefined);
    vi.stubEnv("VERCEL", "1");

    expect(() => modelIdFor("map")).not.toThrow();
  });
});

describe("AI_PROVIDER=google", () => {
  test("is no longer a provider", () => {
    vi.stubEnv("AI_PROVIDER", "google");
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");

    expect(() => modelIdFor("map")).toThrow(/AI_PROVIDER/);
  });
});

/**
 * Stubs the Google key (undefined for none) and restores the global default
 * provider after the test, since routing installs one for the process.
 */
function stubGoogleKey(key: string | undefined) {
  vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", key);
  const previous = globalThis.AI_SDK_DEFAULT_PROVIDER;
  globalThis.AI_SDK_DEFAULT_PROVIDER = undefined;
  onTestFinished(() => {
    globalThis.AI_SDK_DEFAULT_PROVIDER = previous;
  });
}

describe("Gemini API for local development (ADR 0016)", () => {
  test("sends google ids to the Gemini API and every other id to the gateway", () => {
    stubGoogleKey("test-google-key");
    vi.stubEnv("AI_MODEL_MAP", "google/gemini-3.5-flash-lite");

    expect(aiTask("map").model).toBe("google/gemini-3.5-flash-lite");
    const router = globalThis.AI_SDK_DEFAULT_PROVIDER;
    expect(router).toBeDefined();
    const gemini = router!.languageModel("google/gemini-3.5-flash-lite");
    expect(gemini.modelId).toBe("gemini-3.5-flash-lite");
    expect(gemini.provider).toMatch(/google/);
    expect(
      router!.languageModel("xiaomi/mimo-v2.6-flash").provider,
    ).not.toMatch(/google/);
  });

  test("keeps embeddings on the gateway", () => {
    stubGoogleKey("test-google-key");

    expect(aiTask("embed").model).toBe("cohere/embed-v5.0-fast");
    const router = globalThis.AI_SDK_DEFAULT_PROVIDER;
    if (!router || !("embeddingModel" in router)) {
      throw new Error("the Gemini router has no embedding models");
    }
    const embedding = router.embeddingModel("cohere/embed-v5.0-fast");
    expect(embedding.provider).not.toMatch(/google/);
  });

  test("needs the key for a google id", () => {
    stubGoogleKey(undefined);
    vi.stubEnv("AI_MODEL_MAP", "google/gemini-3.5-flash-lite");

    expect(() => aiTask("map")).toThrow(/GOOGLE_GENERATIVE_AI_API_KEY/);
  });

  test("mock mode answers google ids without the key", () => {
    stubGoogleKey(undefined);
    vi.stubEnv("AI_PROVIDER", "mock");
    vi.stubEnv("AI_MODEL_MAP", "google/gemini-3.5-flash-lite");

    expect(aiTask("map").model).toBe("google/gemini-3.5-flash-lite");
  });

  test("is refused on Vercel, where deployments use the gateway", () => {
    stubGoogleKey("test-google-key");
    vi.stubEnv("VERCEL", "1");

    expect(() => modelIdFor("map")).toThrow(/Gemini API key/);
  });
});

describe("gateway routing", () => {
  test("tags every call with its task", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");

    expect(aiTask("topic").providerOptions.gateway).toEqual({
      tags: ["task:topic"],
    });
    expect(aiTask("map").providerOptions.gateway).toEqual({
      tags: ["task:map"],
    });
  });

  test("tasks that share a model reach their own mock", async () => {
    useMockModels({
      map: mockTextModel("Map reply."),
      topic: mockTextModel("A title"),
    });

    const mapResult = await generateText({ ...aiTask("map"), prompt: "Hi" });
    const topicResult = await generateText({
      ...aiTask("topic"),
      prompt: "Hi",
    });

    expect(mapResult.text).toBe("Map reply.");
    expect(topicResult.text).toBe("A title");
    await expect(
      generateText({ ...aiTask("brief"), prompt: "Hi" }),
    ).rejects.toThrow(/No mock model for task "brief"/);
  });
});

describe("topic task", () => {
  test("uses the cheapest model", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
    vi.stubEnv("AI_MODEL_TOPIC", undefined);

    expect(aiTask("topic").model).toBe("meta/muse-ember");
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

    expect(() => modelIdFor("brief")).toThrow(/AI_PROVIDER/);
  });

  test("streams a deterministic reply without any key", async () => {
    stubMockProvider();

    const result = streamText({ ...aiTask("brief"), prompt: "What is 2+2?" });
    const deltas: string[] = [];
    for await (const delta of result.textStream) deltas.push(delta);

    expect(deltas.length).toBeGreaterThan(10);
    expect(deltas.join("")).toBe(
      'Mock reply to "What is 2+2?". This is a deterministic answer from the mock AI. It streams word by word, slowly enough for an end-to-end test to stop it before it ends, and it never calls a real model.',
    );
  });

  test("answers generate calls and embeddings", async () => {
    stubMockProvider();

    const { text } = await generateText({
      ...aiTask("brief"),
      messages: [
        { role: "user", content: "First question" },
        { role: "assistant", content: "First answer" },
        { role: "user", content: "Second question" },
      ],
    });
    const { embedding } = await embed({ ...aiTask("embed"), value: "chunk" });

    expect(text).toMatch(/^Mock reply to "Second question"\./);
    expect(embedding.length).toBeGreaterThan(0);
  });
});

describe("aiTask", () => {
  test("configures retries, Gateway tags and telemetry", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");

    expect(aiTask("map")).toEqual({
      model: AI_TASKS.map.model,
      maxRetries: 3,
      providerOptions: {
        gateway: { tags: ["task:map"] },
      },
      telemetry: { functionId: "map" },
    });
    expect(aiTask("embed").providerOptions.gateway).toEqual({
      tags: ["task:embed"],
    });
  });

  // The pattern for testing feature code that calls a model.
  test("runs AI SDK calls against mock models", async () => {
    useMockModels({
      brief: mockTextModel("PASS"),
      embed: mockEmbeddingModel(4),
    });

    const { text } = await generateText({
      ...aiTask("brief"),
      prompt: "Grade this.",
    });
    const { embedding } = await embed({ ...aiTask("embed"), value: "chunk" });

    expect(text).toBe("PASS");
    expect(embedding).toHaveLength(4);
  });
});

test("textOnlyStep leaves the tool choice alone for a model that takes only auto", () => {
  expect(textOnlyStep("xiaomi/mimo-v2.6-flash")).toEqual({
    toolChoice: "none",
  });
  expect(textOnlyStep("meta/muse-ember")).toBeUndefined();
});
