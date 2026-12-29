// @vitest-environment node
import { APICallError, Output } from "ai";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { describe, expect, test, vi } from "vitest";
import { RetryableError } from "workflow";
import { z } from "zod";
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
  task: "ingest",
} as const;

function adminWith(usage: FakeRow[] = []) {
  const db = fakeSupabase({
    tables: {
      ai_usage: usage,
      ai_call_contents: [],
      courses: [],
      ai_task_settings: [],
    },
    foreignKeys: { ai_usage: { course_id: "courses" } },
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

    expect(result.ok && (await result.output)).toBe("Hello");
    expect(db.tables.ai_usage).toEqual([
      expect.objectContaining({
        owner: STUDENT,
        task: "ingest",
        model_id: aiTask("ingest").model,
        input_tokens: expect.any(Number),
      }),
    ]);
  });

  test("a reached Daily limit makes no call and says so", async () => {
    const model = mockTextModel("Hello");
    useMockModels({ ingest: model });
    const { db, admin } = reachedLimit();

    expect(await stream(admin)).toEqual({
      ok: false,
      reason: "Daily limit reached",
    });
    expect(model.doStreamCalls).toHaveLength(0);
    expect(db.tables.ai_usage).toHaveLength(1);
  });

  test("a daily-quota error counts as the Daily limit and costs nothing", async () => {
    useMockModels({ ingest: failingModel(quotaError) });
    const { db, admin } = adminWith();

    expect(await stream(admin)).toEqual({
      ok: false,
      reason: "Daily limit reached",
    });
    expect(db.tables.ai_usage).toEqual([
      expect.objectContaining({
        cost_usd: 0,
        estimated: false,
        failure: expect.stringContaining("Quota exceeded"),
        finished_at: expect.any(String),
      }),
    ]);
  });

  test("a used-up budget of the app is said as such, not left to callFailed", async () => {
    const error = Object.assign(new Error("Team budget exceeded."), {
      name: "GatewayInternalServerError",
    });
    useMockModels({ ingest: failingModel(error) });
    const { db, admin } = adminWith();

    expect(await stream(admin)).toEqual({
      ok: false,
      reason: expect.stringContaining("budget is used up"),
    });
    expect(db.tables.ai_usage).toEqual([
      expect.objectContaining({ cost_usd: 0, estimated: false }),
    ]);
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
    expect(db.tables.ai_usage).toEqual([
      expect.objectContaining({
        cost_usd: 0,
        failure: expect.stringContaining("Rate limit exceeded"),
      }),
    ]);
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

const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";

describe("the record of a call", () => {
  const usage = {
    inputTokens: { total: 1000, noCache: 100, cacheRead: 900, cacheWrite: 0 },
    outputTokens: { total: 200, text: 50, reasoning: 150 },
  };
  type Metadata = Record<string, Record<string, string>>;
  const encrypted: Metadata = { openai: { reasoningEncryptedContent: "x" } };
  const answer = (gateway: Record<string, string> = {}) =>
    new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: [
            {
              type: "reasoning-start",
              id: "r",
              providerMetadata: encrypted,
            },
            { type: "reasoning-delta", id: "r", delta: "Think" },
            { type: "reasoning-end", id: "r" },
            { type: "text-start", id: "t" },
            { type: "text-delta", id: "t", delta: "Hello" },
            { type: "text-end", id: "t" },
            {
              type: "finish",
              finishReason: { unified: "stop", raw: undefined },
              usage,
              providerMetadata: { gateway } as Metadata,
            },
          ],
        }),
      }),
    });

  test("holds what was sent and answered, without file bytes or encrypted reasoning", async () => {
    useMockModels({ ingest: answer({ cost: "0.00012" }) });
    const { db, admin } = adminWith();
    db.tables.courses.push({ id: COURSE });

    await meteredStream(
      admin,
      { ...scope, courseId: COURSE, run: { kind: "parse", id: "m1" } },
      {
        ...aiTask("ingest"),
        reasoning: "low",
        instructions: "Transcribe.",
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: "Page 1" },
              {
                type: "file",
                data: new Uint8Array([1, 2, 3]),
                mediaType: "image/png",
              },
            ],
          },
        ],
      },
    );

    const [call] = db.tables.ai_usage;
    expect(call).toMatchObject({
      course_id: COURSE,
      run_kind: "parse",
      run_id: "m1",
      effort: "low",
      prompt_version: expect.stringMatching(/^[0-9a-f]{10}$/),
      input_tokens: 1000,
      cached_input_tokens: 900,
      output_tokens: 200,
      reasoning_tokens: 150,
      estimated: false,
      gateway_cost_usd: 0.00012,
      finish_reason: "stop",
      finished_at: expect.any(String),
    });
    const [contents] = db.tables.ai_call_contents;
    expect(contents).toMatchObject({
      call_id: call?.id,
      owner: STUDENT,
      course_id: COURSE,
      request: {
        instructions: "Transcribe.",
        messages: [
          {
            content: [
              { type: "text", text: "Page 1" },
              { data: { bytes: 3, sha256: expect.any(String) } },
            ],
          },
        ],
      },
      response: {
        steps: [
          {
            content: [
              { type: "reasoning", text: "Think" },
              { type: "text", text: "Hello" },
            ],
          },
        ],
      },
    });
    expect(JSON.stringify(contents)).not.toContain("reasoningEncryptedContent");
  });

  test("exists with an estimated cost while the call runs", async () => {
    const { db, admin } = adminWith();
    const during: FakeRow[] = [];
    const model = mockTextModel("Hello");
    useMockModels({
      ingest: new MockLanguageModelV4({
        doStream: async (options) => {
          during.push({ ...db.tables.ai_usage[0] });
          return model.doStream(options);
        },
      }),
    });

    await stream(admin);

    expect(during).toEqual([
      expect.objectContaining({
        estimated: true,
        cost_usd: expect.toSatisfy((cost: number) => cost > 0),
      }),
    ]);
    expect(during[0]?.finished_at).toBeUndefined();
    expect(db.tables.ai_usage).toHaveLength(1);
  });

  test("keeps the cost but no contents when the Course is already deleted", async () => {
    useMockModels({ ingest: answer() });
    const { db, admin } = adminWith();

    const result = await meteredStream(
      admin,
      { ...scope, courseId: COURSE },
      { ...aiTask("ingest"), prompt: "Hi" },
    );

    expect(result.ok).toBe(true);
    expect(db.tables.ai_usage).toHaveLength(1);
    expect(db.tables.ai_call_contents).toEqual([]);
  });

  const ending = (...end: object[]) =>
    new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start" as const, id: "t" },
            { type: "text-delta" as const, id: "t", delta: "a".repeat(400) },
            { type: "text-end" as const, id: "t" },
            ...(end as Array<{ type: "error"; error: unknown }>),
          ],
        }),
      }),
    });

  test("estimates a finished call that reports no tokens", async () => {
    const unknown = { total: undefined, noCache: undefined };
    useMockModels({
      ingest: ending({
        type: "finish",
        finishReason: { unified: "stop", raw: undefined },
        usage: { inputTokens: unknown, outputTokens: unknown },
      }),
    });
    const { db, admin } = adminWith();

    expect((await stream(admin)).ok).toBe(true);

    expect(db.tables.ai_usage).toEqual([
      expect.objectContaining({ estimated: true, output_tokens: 100 }),
    ]);
  });

  test("keeps the reported tokens when an error follows them", async () => {
    useMockModels({
      ingest: ending(
        {
          type: "finish",
          finishReason: { unified: "stop", raw: undefined },
          usage,
        },
        { type: "error", error: new Error("late") },
      ),
    });
    const { db, admin } = adminWith();

    await expect(stream(admin)).rejects.toThrow("late");

    expect(db.tables.ai_usage).toEqual([
      expect.objectContaining({
        estimated: false,
        input_tokens: 1000,
        output_tokens: 200,
        failure: expect.stringContaining("late"),
      }),
    ]);
  });

  test("says when the answer was no valid output", async () => {
    useMockModels({ ingest: mockTextModel('{"cut": "of') });
    const { db, admin } = adminWith();

    const result = await meteredStream(admin, scope, {
      ...aiTask("ingest"),
      prompt: "Hi",
      output: Output.object({
        schema: z.object({ cut: z.string() }),
      }) as never,
    });

    await expect(result.ok && result.output).rejects.toThrow();
    expect(db.tables.ai_usage).toEqual([
      expect.objectContaining({
        estimated: false,
        output_tokens: 20,
        failure: expect.stringMatching(/No object generated/),
      }),
    ]);
  });

  test("of a call that broke off counts what had arrived", async () => {
    useMockModels({
      ingest: new MockLanguageModelV4({
        doStream: async () => ({
          stream: simulateReadableStream({
            chunks: [
              { type: "text-start", id: "t" },
              { type: "text-delta", id: "t", delta: "a".repeat(400) },
              { type: "error", error: new Error("connection lost") },
            ],
          }),
        }),
      }),
    });
    const { db, admin } = adminWith();

    await expect(stream(admin)).rejects.toThrow("connection lost");

    expect(db.tables.ai_usage).toEqual([
      expect.objectContaining({
        estimated: true,
        output_tokens: 100,
        failure: expect.stringContaining("connection lost"),
      }),
    ]);
    expect(db.tables.ai_call_contents[0]?.response).toMatchObject({
      text: "a".repeat(400),
    });
  });
});

describe("the Course limit", () => {
  const spent = (courseId: string, costUsd: number) => ({
    owner: STUDENT,
    course_id: courseId,
    cost_usd: costUsd,
    created_at: "2026-01-01T00:00:00.000Z",
  });
  const call = (admin: AdminSupabase) =>
    meteredStream(
      admin,
      { ...scope, courseId: COURSE },
      { ...aiTask("ingest"), prompt: "Hi" },
    );

  test("is $5 for all time unless set, and stops the call with its reason", async () => {
    vi.stubEnv("AI_COURSE_LIMIT_USD", "");
    const model = mockTextModel("Hello");
    useMockModels({ ingest: model });
    const { db, admin } = adminWith([spent(COURSE, 5)]);
    db.tables.courses.push({ id: COURSE });

    expect(await call(admin)).toEqual({
      ok: false,
      reason: "This course has reached its AI cost limit",
    });
    expect(model.doStreamCalls).toHaveLength(0);
  });

  test("ignores what other Courses cost", async () => {
    vi.stubEnv("AI_COURSE_LIMIT_USD", "5");
    useMockModels({ ingest: mockTextModel("Hello") });
    const { db, admin } = adminWith([spent("another", 9), spent(COURSE, 4)]);
    db.tables.courses.push({ id: COURSE });

    expect((await call(admin)).ok).toBe(true);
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
