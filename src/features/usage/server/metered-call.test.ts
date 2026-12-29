// @vitest-environment node
import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, test, vi } from "vitest";
import { RetryableError } from "workflow";
import { mockTextModel, useMockModels } from "@/lib/ai/testing";
import { CallTimeoutError } from "@/lib/ai/call-timeout";
import { aiTask } from "@/lib/ai/models";
import { fakeSupabase, type FakeRow } from "@/lib/supabase/testing";
import {
  markAdminClient,
  type AdminSupabase,
  type Supabase,
} from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));

const { meteredStream } = await import("./metered-call");

const STUDENT = "11111111-1111-1111-1111-111111111111";
const scope = {
  studentId: STUDENT,
  traceName: "test-call",
  task: "ingest",
} as const;

function adminWith(usage: FakeRow[] = []) {
  const db = fakeSupabase({
    tables: { ai_usage: usage },
    defaults: { ai_usage: () => ({ created_at: new Date().toISOString() }) },
  });
  return {
    db,
    admin: markAdminClient(db as unknown as Supabase) as AdminSupabase,
  };
}

function reachedLimit() {
  vi.stubEnv("AI_DAILY_LIMIT_USD", "1");
  return adminWith([
    { owner: STUDENT, cost_usd: 1, created_at: new Date().toISOString() },
  ]);
}

const quotaError = new APICallError({
  message: "Quota exceeded",
  url: "https://example.com",
  requestBodyValues: {},
  statusCode: 429,
  responseBody: '{"error":{"message":"Requests per day exceeded"}}',
  isRetryable: false,
});

function failingModel(error: Error) {
  return new MockLanguageModelV4({
    doStream: async () => {
      throw error;
    },
  });
}

const stream = (admin: AdminSupabase) =>
  meteredStream(admin, scope, {
    ...aiTask("ingest"),
    prompt: "Hi",
  });

describe("meteredStream", () => {
  test("records usage with the answering model and returns the output", async () => {
    useMockModels({ ingest: mockTextModel("Hello") });
    const { db, admin } = adminWith();

    const result = await stream(admin);

    expect(await result?.output).toBe("Hello");
    expect(db.tables.ai_usage).toEqual([
      expect.objectContaining({
        owner: STUDENT,
        task: "ingest",
        model_id: aiTask("ingest").model,
        input_tokens: expect.any(Number),
      }),
    ]);
  });

  test("a reached Daily limit makes no call and gives null", async () => {
    const model = mockTextModel("Hello");
    useMockModels({ ingest: model });
    const { db, admin } = reachedLimit();

    expect(await stream(admin)).toBeNull();
    expect(model.doStreamCalls).toHaveLength(0);
    expect(db.tables.ai_usage).toHaveLength(1);
  });

  test("a daily-quota error gives null and records nothing", async () => {
    useMockModels({ ingest: failingModel(quotaError) });
    const { db, admin } = adminWith();

    expect(await stream(admin)).toBeNull();
    expect(db.tables.ai_usage).toEqual([]);
  });

  test("the Gateway's rate limit is the step's retry after the wait it names, not callFailed", async () => {
    useMockModels({
      ingest: failingModel(
        Object.assign(new Error("Rate limit exceeded. Retry after 20s."), {
          name: "GatewayRateLimitError",
        }),
      ),
    });
    const { db, admin } = adminWith();
    const callFailed = vi.fn(() => {
      throw new Error("the step's own");
    });

    const failed = await meteredStream(
      admin,
      { ...scope, callFailed },
      { ...aiTask("ingest"), maxRetries: 0, prompt: "Hi" },
    ).catch((error: unknown) => error);

    expect(RetryableError.is(failed)).toBe(true);
    const waitMs = (failed as RetryableError).retryAfter.getTime() - Date.now();
    expect(waitMs).toBeGreaterThan(19_000);
    expect(waitMs).toBeLessThanOrEqual(20_000);
    expect(callFailed).not.toHaveBeenCalled();
    expect(db.tables.ai_usage).toEqual([]);
  });

  test("another error goes to callFailed", async () => {
    useMockModels({ ingest: failingModel(new Error("boom")) });
    const { admin } = adminWith();
    const call = meteredStream(
      admin,
      {
        ...scope,
        callFailed: () => {
          throw new Error("the step's own");
        },
      },
      { ...aiTask("ingest"), maxRetries: 0, prompt: "Hi" },
    );

    await expect(call).rejects.toThrow("the step's own");
  });
});

/** A model whose stream never answers until its call is aborted. */
function hangingModel() {
  return new MockLanguageModelV4({
    doStream: ({ abortSignal }) =>
      new Promise((_, reject) => {
        abortSignal?.addEventListener("abort", () =>
          reject(abortSignal.reason),
        );
      }),
  });
}

describe("a timed-out call", () => {
  test("is a CallTimeoutError for callFailed, its usage estimated from what it sent", async () => {
    useMockModels({ ingest: hangingModel() });
    const { db, admin } = adminWith();
    const callFailed = vi.fn((error: unknown) => {
      throw error;
    });

    const failed = await meteredStream(
      admin,
      { ...scope, callFailed },
      {
        ...aiTask("ingest"),
        timeout: { totalMs: 20 },
        instructions: "Answer.",
        messages: [{ role: "user", content: "a".repeat(400) }],
      },
    ).catch((error: unknown) => error);

    expect(failed).toBeInstanceOf(CallTimeoutError);
    expect(callFailed).toHaveBeenCalledOnce();
    expect(db.tables.ai_usage).toEqual([
      expect.objectContaining({
        task: "ingest",
        estimated: true,
        input_tokens: expect.toSatisfy((tokens: number) => tokens >= 100),
        output_tokens: 0,
      }),
    ]);
  });
});
