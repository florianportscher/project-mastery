import { describe, expect, it, vi } from "vitest";
import { AgentError } from "./config";
import { stagingEnv, stagingWriteRequest, writeStaging } from "./staging";

const BASE = "https://abcd1234.supabase.co";
const ENV = {
  STAGING_SUPABASE_URL: `${BASE}/`,
  STAGING_SUPABASE_SECRET_KEY: "sb_secret_test",
};

describe("stagingEnv", () => {
  it("reads both variables and drops a trailing slash from the URL", () => {
    expect(stagingEnv(ENV)).toEqual({
      url: BASE,
      secretKey: "sb_secret_test",
    });
  });

  it("names the variables that are missing", () => {
    expect(() => stagingEnv({ STAGING_SUPABASE_URL: BASE })).toThrow(
      /STAGING_SUPABASE_SECRET_KEY/,
    );
  });

  it("refuses a URL without https", () => {
    expect(() =>
      stagingEnv({
        STAGING_SUPABASE_URL: "http://127.0.0.1:54321",
        STAGING_SUPABASE_SECRET_KEY: "sb_secret_test",
      }),
    ).toThrow(AgentError);
  });
});

describe("stagingWriteRequest", () => {
  it("accepts an insert, a filtered update and a filtered delete", () => {
    expect(stagingWriteRequest(BASE, "POST courses", '{"a":1}').method).toBe(
      "POST",
    );
    expect(
      stagingWriteRequest(BASE, "patch courses?id=eq.7", '{"a":1}').method,
    ).toBe("PATCH");
    expect(
      stagingWriteRequest(BASE, "DELETE courses?id=eq.7", undefined),
    ).toEqual({
      url: new URL(`${BASE}/rest/v1/courses?id=eq.7`),
      method: "DELETE",
    });
  });

  it.each([
    ["GET courses", undefined],
    ["POST rpc/set_chunk_embeddings", "{}"],
    ["POST courses/7", "{}"],
    ["PATCH courses", '{"a":1}'],
    ["PATCH courses?select=id", '{"a":1}'],
    ["DELETE courses", undefined],
    ["POST courses", undefined],
    ["POST courses", "not json"],
    ["POST courses extra", "{}"],
    ["courses", "{}"],
  ])("refuses %j", (input, body) => {
    expect(() => stagingWriteRequest(BASE, input, body)).toThrow(AgentError);
  });
});

describe("writeStaging", () => {
  it("sends the method and body with the secret key and returns the rows", async () => {
    const fetchFn = vi.fn(
      async () => new Response('[{"id": 7}]', { status: 200 }),
    );
    const output = await writeStaging(
      "PATCH courses?id=eq.7",
      '{"title":"x"}',
      ENV,
      fetchFn,
    );

    expect(output).toBe('[{"id":7}]');
    const [requested, init] = fetchFn.mock.calls[0] as unknown as [
      URL,
      RequestInit,
    ];
    expect(requested.toString()).toBe(`${BASE}/rest/v1/courses?id=eq.7`);
    expect(init.method).toBe("PATCH");
    expect(init.body).toBe('{"title":"x"}');
    expect(init.headers).toMatchObject({
      apikey: "sb_secret_test",
      Prefer: "return=representation",
    });
  });

  it("upserts when the insert names on_conflict", async () => {
    const fetchFn = vi.fn(async () => new Response("[]", { status: 201 }));
    await writeStaging("POST courses?on_conflict=id", '{"id":1}', ENV, fetchFn);
    const [, init] = fetchFn.mock.calls[0] as unknown as [URL, RequestInit];
    expect(init.headers).toMatchObject({
      Prefer: "return=representation,resolution=merge-duplicates",
    });
  });

  it("reports a failed write without the key", async () => {
    const fetchFn = vi.fn(
      async () => new Response('{"message":"violates"}', { status: 409 }),
    );
    const error = await writeStaging("POST courses", "{}", ENV, fetchFn).catch(
      (e) => e,
    );
    expect(error.message).toContain("409");
    expect(error.message).not.toContain("sb_secret_test");
  });
});
