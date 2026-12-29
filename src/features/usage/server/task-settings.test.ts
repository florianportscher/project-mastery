// @vitest-environment node
import { MockLanguageModelV4, MockProviderV4 } from "ai/test";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { aiTask } from "@/lib/ai/models";
import { MODEL_PRICES } from "@/lib/ai/prices";
import { mockTextModel, useMockModels } from "@/lib/ai/testing";
import { fakeSupabase, type FakeRow } from "@/lib/supabase/testing";
import {
  markAdminClient,
  type AdminSupabase,
  type Supabase,
} from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));

const { meteredStream } = await import("./metered-call");

const STUDENT = "11111111-1111-1111-1111-111111111111";
const DEVELOPER = "22222222-2222-2222-2222-222222222222";

describe("a developer's own settings for a task", () => {
  const OTHER_MODEL = "acme/other";
  beforeAll(() => {
    MODEL_PRICES[OTHER_MODEL] = { input: 2, output: 10, cachedInput: 0.1 };
  });
  afterAll(() => {
    delete MODEL_PRICES[OTHER_MODEL];
  });
  const settings = (over: FakeRow) => ({
    task: "ingest",
    model_id: null,
    effort: null,
    instructions: null,
    ...over,
  });

  /** Makes one call for `owner` and gives what reached which model. */
  async function callWith(owner: string, stored: FakeRow) {
    const answered: string[] = [];
    const model = (modelId: string) => {
      const mock = mockTextModel("Hello");
      return new MockLanguageModelV4({
        modelId,
        doStream: (options) => {
          answered.push(modelId);
          sent.push(options);
          return mock.doStream(options);
        },
      });
    };
    const sent: Array<Parameters<MockLanguageModelV4["doStream"]>[0]> = [];
    const ids = [aiTask("ingest").model, OTHER_MODEL];
    globalThis.AI_SDK_DEFAULT_PROVIDER = new MockProviderV4({
      languageModels: Object.fromEntries(ids.map((id) => [id, model(id)])),
    });
    const db = fakeSupabase({
      tables: {
        ai_usage: [],
        ai_call_contents: [],
        ai_task_settings: [settings({ owner, ...stored })],
        profiles: [
          { id: STUDENT, developer: false },
          { id: DEVELOPER, developer: true },
        ],
      },
      foreignKeys: { ai_task_settings: { owner: "profiles" } },
    });
    const result = await meteredStream(
      markAdminClient(db as unknown as Supabase) as AdminSupabase,
      { studentId: owner, task: "ingest" },
      {
        ...aiTask("ingest"),
        reasoning: "none",
        instructions: "The app's prompt",
        prompt: "Hi",
      },
    );
    expect(result.ok).toBe(true);
    return { answered, sent: sent[0]!, usage: db.tables.ai_usage[0]!, db };
  }

  test("reach the model, the price and the record", async () => {
    useMockModels({});
    const { answered, sent, usage, db } = await callWith(DEVELOPER, {
      model_id: OTHER_MODEL,
      effort: "high",
      instructions: "My prompt",
    });

    expect(answered).toEqual([OTHER_MODEL]);
    expect(sent.reasoning).toBe("high");
    expect(sent.prompt[0]).toMatchObject({
      role: "system",
      content: "My prompt",
    });
    // 10 tokens in at $2 and 20 out at $10 per million.
    expect(usage).toMatchObject({ model_id: OTHER_MODEL, effort: "high" });
    expect(usage.cost_usd).toBeCloseTo(0.00022);
    expect(db.tables.ai_call_contents[0]).toMatchObject({
      request: { instructions: "My prompt" },
    });
  });

  test("leave what is not set as the app has it", async () => {
    useMockModels({});
    const { answered, sent } = await callWith(DEVELOPER, { effort: "low" });

    expect(answered).toEqual([aiTask("ingest").model]);
    expect(sent.reasoning).toBe("low");
    expect(sent.prompt[0]).toMatchObject({ content: "The app's prompt" });
  });

  test("do nothing for another task or without the flag", async () => {
    useMockModels({});
    const changed = { model_id: OTHER_MODEL, effort: "max" };
    for (const [owner, stored] of [
      [STUDENT, changed],
      [DEVELOPER, { ...changed, task: "another" }],
    ] as const) {
      const { answered, sent } = await callWith(owner, stored);
      expect(answered).toEqual([aiTask("ingest").model]);
      expect(sent.reasoning).toBe("none");
    }
  });

  test("ignore a model without a price and an unknown effort", async () => {
    useMockModels({});
    const { answered, sent } = await callWith(DEVELOPER, {
      model_id: "acme/unpriced",
      effort: "enormous",
    });
    expect(answered).toEqual([aiTask("ingest").model]);
    expect(sent.reasoning).toBe("none");
  });
});
