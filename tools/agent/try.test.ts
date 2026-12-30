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

/** The stored calls of this branch, and a folder to put one into. */
const stored = () => {
  const [branch] = readdirSync(dir);
  const folder = path.join(dir, branch!);
  return {
    folder,
    tries: readdirSync(folder)
      .toSorted()
      .map(
        (name) =>
          JSON.parse(readFileSync(path.join(folder, name), "utf8")) as {
            costUsd: number;
            answer?: string;
          },
      ),
  };
};

/** A model whose stream breaks with `error` after `text`. */
const breakingModel = (text: string, error: Error) =>
  new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: "1" },
          { type: "text-delta", id: "1", delta: text },
          { type: "error", error },
        ],
      }),
    }),
  });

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
  expect(stored().tries).toMatchObject([{ answer: '{"sections":[]}' }]);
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

it("sends nothing that could pass the branch's limit, also counting calls that never ended", async () => {
  const model = mockTextModel("An answer");
  useMockModels({ outline: model });
  await tryCall([CALL]);
  writeFileSync(
    path.join(stored().folder, "0.json"),
    JSON.stringify({ costUsd: 0.095, failure: "It never ended." }),
  );

  await expect(tryCall([CALL, "--times", "2"])).rejects.toThrow(
    /has spent \$0\.0950.*over the limit of \$0\.10/,
  );
  expect(model.doStreamCalls).toHaveLength(1);
  // What is paid already stays free, and the maintainer can allow more.
  await tryCall([CALL]);
  await tryCall([CALL, "--times", "2", "--limit", "0.2"]);
  expect(model.doStreamCalls).toHaveLength(2);
});

it("counts nothing for a refused call and asks again, but counts one that broke off", async () => {
  const refused = Object.assign(new Error("No credit."), {
    responseBody: "Top up your credits",
  });
  useMockModels({
    outline: new MockLanguageModelV4({
      doStream: async () => {
        throw refused;
      },
    }),
  });
  expect(await tryCall([CALL])).toMatch(
    /FAILED: Error: No credit\.\nTop up your credits/,
  );
  expect(stored().tries).toMatchObject([{ costUsd: 0 }]);

  useMockModels({
    outline: breakingModel("Half an answer", new Error("Gone.")),
  });
  expect(await tryCall([CALL])).toContain("FAILED: Error: Gone.");
  const { tries } = stored();
  expect(tries).toHaveLength(2);
  expect(tries.some(({ costUsd }) => costUsd > 0)).toBe(true);
  expect(tries.every(({ answer }) => answer === undefined)).toBe(true);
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

  await tryCall([CALL, "--staging"]);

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
});
