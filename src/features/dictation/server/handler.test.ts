// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { MockTranscriptionModelV4 } from "ai/test";
import { beforeEach, expect, test, vi } from "vitest";
import { mockTranscription } from "@/lib/ai/testing";
import { silenceLogs } from "@/lib/log-testing";
import { fakeSupabase, type FakeRow } from "@/lib/supabase/testing";

vi.mock("server-only", () => ({}));

const STUDENT = "11111111-1111-1111-1111-111111111111";
const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";
const RECORDING = readFileSync(
  path.join(process.cwd(), "e2e/files/dictation.webm"),
);
let signedIn: string | null = STUDENT;
let cannotFinish = false;
let db = createDb();

function createDb() {
  return fakeSupabase({
    userId: STUDENT,
    canAccess: (_table, row) => row.owner === signedIn,
    tables: {
      courses: [{ id: COURSE, owner: STUDENT, name: "Statistics" }],
      ai_usage: [] as FakeRow[],
      profiles: [] as FakeRow[],
    },
    functions: {
      begin_dictation: (call, tables) => {
        const id = `call-${tables.ai_usage.length}`;
        tables.ai_usage.push({
          ...call,
          id,
          owner: STUDENT,
          created_at: new Date().toISOString(),
        });
        return id;
      },
      finish_dictation: ({ call_id, ...result }, tables) => {
        if (cannotFinish) throw new Error("no connection");
        Object.assign(
          tables.ai_usage.find(({ id }) => id === call_id)!,
          result,
        );
        return null;
      },
    },
  });
}

vi.mock("@/lib/auth/user", () => ({
  getUser: async () => (signedIn ? { id: signedIn, email: undefined } : null),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));

beforeEach(() => {
  signedIn = STUDENT;
  cannotFinish = false;
  db = createDb();
  silenceLogs("error");
});

/** Hears this in every recording. */
const hears = (text: string | Error) => {
  const heard: Uint8Array[] = [];
  mockTranscription(
    new MockTranscriptionModelV4({
      doGenerate: async ({ audio }) => {
        heard.push(audio as Uint8Array);
        if (text instanceof Error) throw text;
        return {
          text,
          segments: [],
          language: "de",
          durationInSeconds: undefined,
          warnings: [],
          response: { timestamp: new Date(), modelId: "mock" },
        };
      },
    }),
  );
  return heard;
};

async function dictate(body: BodyInit = RECORDING, course: string = COURSE) {
  const { handleDictation } = await import("./handler");
  return handleDictation(
    new Request(`http://localhost/api/dictation?course=${course}`, {
      method: "POST",
      body,
    }),
  );
}
const usage = () => db.tables.ai_usage;

test("answers the text and records one cost, by the recording's length", async () => {
  const heard = hears(" Der Mittelwert. ");

  const response = await dictate();

  expect(await response.json()).toEqual({ text: "Der Mittelwert." });
  // The model reads no WebM.
  expect(new TextDecoder().decode(heard[0]!.slice(0, 4))).toBe("OggS");
  expect(usage()).toEqual([
    expect.objectContaining({
      course_id: COURSE,
      model_id: "microsoft/mai-transcribe-2.5",
    }),
  ]);
  const { cost_usd, request } = usage()[0]!;
  expect(cost_usd).toBeGreaterThan(0);
  // At $0.10 an hour, a recording of seconds.
  expect(cost_usd).toBeLessThan(0.001);
  // Only how large it was, never what was recorded.
  expect(JSON.stringify(request).length).toBeLessThan(300);
});

test("silence is an empty text, not an error, and is paid for", async () => {
  hears("");
  const response = await dictate();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ text: "" });
  expect(usage()).toHaveLength(1);
});

test("many at once count against each other while they run", async () => {
  let during = 0;
  mockTranscription(
    new MockTranscriptionModelV4({
      doGenerate: async () => {
        during = Number(usage()[0]?.cost_usd);
        throw new Error("down");
      },
    }),
  );
  await dictate();
  expect(during).toBeGreaterThan(0);
});

test("the words arrive even if only recording them fails", async () => {
  hears("Hello");
  cannotFinish = true;
  expect(await (await dictate()).json()).toEqual({ text: "Hello" });
  expect(usage()[0]!.cost_usd).toBeGreaterThan(0);
});

test("a model that fails leaves a trace and keeps its cost", async () => {
  hears(new Error("down"));
  expect((await dictate()).status).toBe(502);
  expect(usage()).toEqual([
    expect.objectContaining({
      cost_usd: expect.any(Number),
      failure: expect.stringContaining("down"),
    }),
  ]);
});

test("the limits hold before the model is called", async () => {
  const heard = hears("Hello");
  usage().push({
    owner: STUDENT,
    course_id: COURSE,
    cost_usd: 1000,
    created_at: new Date().toISOString(),
  });
  const response = await dictate();
  expect(response.status).toBe(429);
  expect(await response.text()).toMatch(/limit.*\.$/i);
  expect(heard).toHaveLength(0);
});

test.each([
  ["what is no recording", "hello", COURSE, 415],
  ["too much of it", new Uint8Array(4 * 1024 * 1024 + 1), COURSE, 413],
  ["a Course that isn't there", RECORDING, STUDENT, 404],
  ["a Course that can't be", RECORDING, "x", 404],
])("refuses %s", async (_, body, course, status) => {
  const heard = hears("Hello");
  expect((await dictate(body, course)).status).toBe(status);
  expect(heard).toHaveLength(0);
});

test("refuses who is signed out", async () => {
  const heard = hears("Hello");
  signedIn = null;
  expect((await dictate()).status).toBe(401);
  expect(heard).toHaveLength(0);
});
