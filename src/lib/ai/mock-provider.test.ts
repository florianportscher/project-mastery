import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { mockReply } = await import("./mock-provider");

const file = (filename: string, mediaType: string) => ({
  type: "file",
  filename,
  mediaType,
  data: { type: "data", data: new Uint8Array([1, 2, 3]) },
});

describe("mockReply", () => {
  test("names the files of the last user message", () => {
    const reply = mockReply([
      { role: "system", content: "Be a tutor." },
      {
        role: "user",
        content: [
          { type: "text", text: "Explain these" },
          file("Lecture 3", "application/pdf"),
          file("Sheet 1", "image/png"),
        ],
      },
    ]);

    expect(reply).toContain('Mock reply to "Explain these".');
    expect(reply).toContain(
      "Attached: Lecture 3 (application/pdf), Sheet 1 (image/png).",
    );
  });

  test("names no files when the last user message has none", () => {
    const reply = mockReply([
      { role: "user", content: [file("Lecture 3", "application/pdf")] },
      { role: "assistant", content: [{ type: "text", text: "Sure." }] },
      { role: "user", content: [{ type: "text", text: "Thanks" }] },
    ]);

    expect(reply).not.toContain("Attached");
  });
});

describe("structured output on AI_PROVIDER=mock", () => {
  test("answers with an object that fits the schema, its text holding a formula", async () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    const { generateText, Output } = await import("ai");
    const { z } = await import("zod");
    const { aiTask } = await import("./models");
    const schema = z.object({
      items: z.array(
        z.object({
          text: z.string(),
          kind: z.enum(["first", "second"]),
          note: z.string().nullable(),
          count: z.number(),
          done: z.boolean(),
        }),
      ),
    });

    const { output } = await generateText({
      ...aiTask("ingest"),
      output: Output.object({ schema }),
      prompt: "Read this page.",
    });

    expect(output).toEqual({
      items: [
        {
          text: expect.stringMatching(/\$[^$]+\$/),
          kind: "first",
          note: null,
          count: 1,
          done: false,
        },
      ],
    });
    vi.unstubAllEnvs();
  });

  test("lists every value of an array of enum values, so ids from the prompt all come back", async () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    const { generateText, Output } = await import("ai");
    const { z } = await import("zod");
    const { aiTask } = await import("./models");
    const schema = z.object({
      groups: z.array(z.object({ ids: z.array(z.enum(["a", "b", "c"])) })),
    });

    const { output } = await generateText({
      ...aiTask("ingest"),
      output: Output.object({ schema }),
      prompt: "Group these.",
    });

    expect(output).toEqual({ groups: [{ ids: ["a", "b", "c"] }] });
    vi.unstubAllEnvs();
  });

  test.each([
    ["an optional field", "$", (z: Zod) => ({ note: z.string().optional() })],
    [
      "a defaulted field",
      "$",
      (z: Zod) => ({ tags: z.array(z.string()).default([]) }),
    ],
    [
      "an optional field inside an array",
      "$.items[]",
      (z: Zod) => ({
        items: z.array(z.object({ note: z.string().optional() })),
      }),
    ],
  ])(
    "fails a schema with %s, as a strict provider such as Muse Ember does",
    async (_, path, fields) => {
      vi.stubEnv("AI_PROVIDER", "mock");
      const { generateText, Output } = await import("ai");
      const { z } = await import("zod");
      const { aiTask } = await import("./models");

      await expect(
        generateText({
          ...aiTask("ingest"),
          maxRetries: 0,
          output: Output.object({
            schema: z.object({ text: z.string(), ...fields(z) }),
          }),
          prompt: "Read this page.",
        }),
      ).rejects.toThrow(`the object at ${path} leaves`);
      vi.unstubAllEnvs();
    },
  );
});

type Zod = typeof import("zod").z;

describe("tutor tool calls on AI_PROVIDER=mock", () => {
  test("leave out every input field the tool does not require, as a real model may", async () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    const { streamText, tool } = await import("ai");
    const { z } = await import("zod");
    const { aiTask } = await import("./models");
    const kcId = "11111111-1111-4111-8111-111111111111";
    const ask = tool({
      inputSchema: z.object({
        prompt: z.string().nullish(),
        parts: z.array(
          z.object({ prompt: z.string().nullish(), kcId: z.string() }),
        ),
      }),
    });

    const result = streamText({
      ...aiTask("chat"),
      tools: { ask },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: `<tutor-context>KC id ${kcId}` },
            { type: "text", text: "Quiz me" },
          ],
        },
      ],
    });

    expect((await result.toolCalls).map((call) => call.input)).toEqual([
      { parts: [{ kcId }, { kcId }] },
    ]);
    vi.unstubAllEnvs();
  });
});

describe("a mock fault", () => {
  async function ask(fault: string) {
    vi.stubEnv("AI_PROVIDER", "mock");
    vi.stubEnv("MOCK_AI_FAULT", fault);
    const { generateText, Output } = await import("ai");
    const { z } = await import("zod");
    const { aiTask } = await import("./models");
    return {
      text: () => generateText({ ...aiTask("chat"), prompt: "Hi" }),
      object: () =>
        generateText({
          ...aiTask("ingest"),
          output: Output.object({ schema: z.object({ a: z.string() }) }),
          prompt: "Read.",
        }),
    };
  }

  test("error fails the call", async () => {
    await expect((await ask("error")).text()).rejects.toThrow(/Mock AI fault/);
    vi.unstubAllEnvs();
  });

  test("timeout fails the call once it is aborted", async () => {
    vi.useFakeTimers();
    const call = expect((await ask("timeout")).text()).rejects.toThrow(
      /timed out/,
    );
    await vi.advanceTimersByTimeAsync(31_000);
    await call;
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  test("empty answers no text", async () => {
    expect((await (await ask("empty")).text()).text).toBe("");
    vi.unstubAllEnvs();
  });

  test("malformed answers JSON that does not parse", async () => {
    await expect((await ask("malformed")).object()).rejects.toThrow();
    vi.unstubAllEnvs();
  });

  describe("on the transcription model", () => {
    async function dictate(fault: string) {
      vi.stubEnv("AI_PROVIDER", "mock");
      vi.stubEnv("MOCK_AI_FAULT", fault);
      const { transcribe } = await import("ai");
      const { aiTask } = await import("./models");
      return transcribe({
        ...aiTask("transcribe"),
        audio: new Uint8Array([1, 2, 3]),
      });
    }

    test("error fails it, empty hears nothing", async () => {
      await expect(dictate("error")).rejects.toThrow();
      expect((await dictate("empty")).text).toBe("");
      vi.unstubAllEnvs();
    });
  });

  test("malformed fails a text call like error", async () => {
    await expect((await ask("malformed")).text()).rejects.toThrow(
      /Mock AI fault/,
    );
    vi.unstubAllEnvs();
  });
});
