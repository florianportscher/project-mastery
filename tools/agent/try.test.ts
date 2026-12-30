// @vitest-environment node
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mockTextModel, useMockModels } from "@/lib/ai/testing";
import { tryCall } from "./try";

vi.mock("server-only", () => ({}));
const { local, staging } = vi.hoisted(() => ({
  local: vi.fn<(query: string) => Promise<object[]>>(),
  staging: vi.fn<(query: string) => Promise<object[]>>(),
}));
vi.mock("./supabase", () => ({ runSql: local }));
vi.mock("./staging", () => ({ readStaging: staging }));

const CALL = "aaaaaaaa-0000-4000-8000-0000000000c1";
const recorded = (task: string, request: object) => [{ task, request }];
const outline = recorded("outline", { prompt: "Document: Script" });

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "tries-"));
  vi.stubEnv("AGENT_TRIES_DIR", dir);
  local.mockReset().mockResolvedValue(outline);
  staging.mockReset().mockResolvedValue(outline);
});
afterEach(() => rmSync(dir, { recursive: true }));

type StoredTry = {
  at: string;
  branch: string;
  costUsd: number;
  answer?: string;
};
const files = () =>
  readdirSync(dir)
    .toSorted()
    .map((name) => path.join(dir, name));
const read = (file: string) =>
  JSON.parse(readFileSync(file, "utf8")) as StoredTry;
const stored = () => files().map(read);
/** Changes the one stored call. */
const change = (values: Partial<StoredTry>) => {
  const [file] = files();
  writeFileSync(file!, JSON.stringify({ ...read(file!), ...values }));
};

/** The most that a call of `outline` can cost. */
const MOST = 0.0084;

it("sends a recorded call with the settings of the checkout, and keeps the answer", async () => {
  const model = mockTextModel('{"sections":[]}');
  useMockModels({ outline: model });

  const text = await tryCall([CALL]);

  const [sent] = model.doStreamCalls;
  expect(sent!.reasoning).toBe("medium");
  expect(JSON.stringify(sent!.prompt)).toContain("You list what a part");
  expect(JSON.stringify(sent!.prompt)).toContain("Document: Script");
  expect(text).toContain('{"sections":[]}');
  expect(text).toContain("20 out");
  expect(text).toContain("of $0.10.");
  expect(stored()).toMatchObject([{ answer: '{"sections":[]}' }]);
  // 10 tokens in, 20 out, and Vercel's price for the tag.
  expect(stored()[0]!.costUsd).toBeCloseTo(0.0000827, 8);
  expect(staging).not.toHaveBeenCalled();
});

it("never pays twice for the same call, unless more answers are asked for", async () => {
  const model = mockTextModel("An answer");
  useMockModels({ outline: model });
  await tryCall([CALL]);

  const again = await tryCall([CALL]);
  expect(model.doStreamCalls).toHaveLength(1);
  expect(again).toContain("nothing paid");
  expect(again).toContain("An answer");

  await tryCall([CALL, "--times", "3"]);
  expect(model.doStreamCalls).toHaveLength(3);

  await tryCall([CALL, "--effort", "low"]);
  expect(model.doStreamCalls).toHaveLength(4);
  expect(model.doStreamCalls[3]!.reasoning).toBe("low");
});

it("knows an answer from another branch, which has its own limit", async () => {
  const model = mockTextModel("An answer");
  useMockModels({ outline: model });
  await tryCall([CALL]);
  change({ branch: "feat/another", costUsd: 0.099 });

  expect(await tryCall([CALL])).toContain("nothing paid");
  expect(model.doStreamCalls).toHaveLength(1);
  await tryCall([CALL, "--times", "2"]);
  expect(model.doStreamCalls).toHaveLength(2);
});

it("doesn't send a call that is still on its way, until it must have ended", async () => {
  const model = mockTextModel("An answer");
  useMockModels({ outline: model });
  const [first, second] = await Promise.allSettled([
    tryCall([CALL]),
    tryCall([CALL]),
  ]);
  expect([first.status, second.status].toSorted()).toEqual([
    "fulfilled",
    "rejected",
  ]);
  expect(model.doStreamCalls).toHaveLength(1);

  // As the file looks after its process was killed.
  change({ answer: undefined, at: new Date().toISOString() });
  await expect(tryCall([CALL])).rejects.toThrow("on its way");
  change({ at: new Date(Date.now() - 180_000).toISOString() });
  await tryCall([CALL]);
  expect(model.doStreamCalls).toHaveLength(2);
});

it("sends nothing that could pass the branch's limit", async () => {
  const model = mockTextModel("An answer");
  useMockModels({ outline: model });
  await tryCall([CALL]);
  change({ costUsd: 0.095 });

  await expect(tryCall([CALL, "--times", "2"])).rejects.toThrow(
    /has spent \$0\.0950.*over the limit of \$0\.10/,
  );
  expect(model.doStreamCalls).toHaveLength(1);
  // What is paid already stays free, and the maintainer can allow more.
  await tryCall([CALL]);
  await tryCall([CALL, "--times", "2", "--limit", "0.2"]);
  expect(model.doStreamCalls).toHaveLength(2);
});

it.each(["20", "Infinity", "0", "-1", "much"])(
  "takes no limit of %s",
  async (limit) => {
    await expect(tryCall([CALL, `--limit=${limit}`])).rejects.toThrow(
      "--limit takes up to 0.5",
    );
  },
);

const failing = (start: () => ReadableStream<never> | never) =>
  new MockLanguageModelV4({
    doStream: async () => ({ stream: start() }),
  });
/** A stream that breaks after reasoning of which no text is shown. */
const breaksOff = () =>
  simulateReadableStream({
    chunks: [
      { type: "reasoning-start", id: "1" },
      { type: "reasoning-delta", id: "1", delta: "" },
      { type: "error", error: new Error("Gone.") },
    ],
  }) as ReadableStream<never>;
/** A stream that closes in the middle of the answer, without an error. */
const endsEarly = () =>
  simulateReadableStream({
    chunks: [
      { type: "text-start", id: "1" },
      { type: "text-delta", id: "1", delta: '{"sections":[{"ti' },
    ],
  }) as ReadableStream<never>;
const throws = (error: Error) => () => {
  throw error;
};
const withStatus = (statusCode: number) =>
  Object.assign(new Error("No."), { statusCode, responseBody: "Top up" });

it.each([
  ["breaks off", breaksOff, "Gone."],
  ["ends early", endsEarly, "ended early"],
  [
    "takes too long",
    throws(new DOMException("Too long.", "TimeoutError")),
    "Too long.",
  ],
  ["fails at the provider", throws(withStatus(500)), "No.\nTop up"],
])(
  "counts a call that %s with the most it can cost",
  async (_, start, reason) => {
    useMockModels({ outline: failing(start) });
    expect(await tryCall([CALL])).toContain(reason);
    const [call] = stored();
    expect(call!.costUsd).toBeGreaterThan(MOST);
    expect(call!.answer).toBeUndefined();

    // So one that never works ends at the limit.
    await expect(async () => {
      for (let i = 0; i < 20; i++) await tryCall([CALL]);
    }).rejects.toThrow("over the limit");
    expect(stored().length).toBeLessThan(12);
  },
);

it("counts in full a call that is refused after it has begun", async () => {
  const error = withStatus(429);
  const start = () =>
    simulateReadableStream({
      chunks: [
        { type: "reasoning-start", id: "1" },
        { type: "reasoning-delta", id: "1", delta: "" },
        { type: "error", error },
      ],
    }) as ReadableStream<never>;
  useMockModels({ outline: failing(start) });
  await tryCall([CALL]);
  expect(stored()[0]!.costUsd).toBeGreaterThan(MOST);
});

it("counts nothing for a call that the provider refused, and asks again", async () => {
  useMockModels({ outline: failing(throws(withStatus(402))) });
  expect(await tryCall([CALL])).toMatch(/FAILED: Error: No\.\nTop up/);
  await tryCall([CALL]);
  expect(stored()).toMatchObject([{ costUsd: 0 }, { costUsd: 0 }]);
});

it("counts nothing when the key is wrong", async () => {
  // As the AI SDK passes it on: without a status.
  const error = new Error("Unauthenticated request to AI Gateway.");
  error.name = "GatewayAuthenticationError";
  useMockModels({ outline: failing(throws(error)) });
  expect(await tryCall([CALL])).toContain("Unauthenticated");
  expect(stored()).toMatchObject([{ costUsd: 0 }]);
});

it("offers the ids of the recorded call, in the form that the checkout asks for", async () => {
  const model = mockTextModel("{}");
  useMockModels({ map_part: model });
  local.mockResolvedValue(
    recorded("map_part", {
      prompt: "S1 Mean",
      outputSchema: {
        properties: {
          topics: {
            description: "Of an earlier version",
            items: {
              properties: {
                title: { enum: ["high", "low"] },
                sections: { items: { type: "string", enum: ["S1", "S2"] } },
              },
            },
          },
        },
      },
    }),
  );

  await tryCall([CALL]);

  const format = JSON.stringify(model.doStreamCalls[0]!.responseFormat);
  expect(format).toContain('"enum":["S1","S2"]');
  expect(format).toContain("confusedWith");
  expect(format).not.toContain("high");
  expect(format).not.toContain("earlier version");
});

it("goes on with a recorded conversation, without what the record can't give back", async () => {
  const model = mockTextModel("On it goes");
  useMockModels({ solve: model });
  const messages = [
    { role: "user", content: "A task" },
    {
      role: "assistant",
      content: [
        { type: "reasoning", text: "Hidden thought" },
        { type: "text", text: "I calculate.", providerOptions: { meta: {} } },
      ],
    },
    { role: "user", content: "Go on" },
  ];
  staging.mockResolvedValue(recorded("solve", { messages }));

  expect(await tryCall([CALL, "--staging"])).toContain(
    "from staging, without the model's earlier reasoning",
  );

  const sent = JSON.stringify(model.doStreamCalls[0]!.prompt);
  expect(sent).toContain("I calculate.");
  expect(sent).not.toContain("Hidden thought");
  expect(sent).not.toContain("meta");
  expect(model.doStreamCalls[0]!.tools).toMatchObject([{ name: "python" }]);
  expect(local).not.toHaveBeenCalled();

  staging.mockResolvedValue(
    recorded("ingest", {
      messages: [{ role: "user", content: [{ type: "file", data: {} }] }],
    }),
  );
  await expect(tryCall([CALL, "--staging"])).rejects.toThrow("no pictures");
});

it("asks a task about the text of a file, and shows it first for free", async () => {
  const model = mockTextModel("An answer");
  useMockModels({ outline: model });
  const input = path.join(dir, "..", `${path.basename(dir)}.txt`);
  writeFileSync(input, "Document: Invented\n");

  const preview = await tryCall(["outline", "--input", input, "--dry"]);
  expect(preview).toMatch(/at most \$0\.0\d+/);
  expect(preview).toContain("## Instructions");
  expect(preview).toContain("[user]\nDocument: Invented");
  expect(readdirSync(dir)).toEqual([]);
  expect(model.doStreamCalls).toHaveLength(0);

  await tryCall(["outline", "--input", input]);
  expect(JSON.stringify(model.doStreamCalls[0]!.prompt)).toContain("Invented");
  rmSync(input);
  await expect(tryCall(["outline"])).rejects.toThrow("--input");
  await expect(tryCall(["outline", "--input", input])).rejects.toThrow(
    "There is no file",
  );
});
