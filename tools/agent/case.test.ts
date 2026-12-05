import { describe, expect, it } from "vitest";
import { citedObservations, transcript } from "./case";
import { requestOf, trace, traceHtml } from "./case-trace";

describe("requestOf", () => {
  const call = (traceName: string, input: unknown) =>
    ({ id: "x", traceName, input }) as Parameters<typeof requestOf>[0];

  it("gives a chat-reply call's messages and tools as archived", () => {
    const input = JSON.stringify({
      messages: [{ role: "system", content: "You tutor." }],
      tools: [{ name: "ask", inputSchema: {} }],
    });
    expect(requestOf(call("chat-reply", input))).toEqual(JSON.parse(input));
  });

  it("refuses other calls", () => {
    expect(() => requestOf(call("chat-title", "[]"))).toThrow("chat-reply");
  });
});

describe("citedObservations", () => {
  it("adds issues once, in order, with or without #", () => {
    expect(citedObservations([419, 417], ["#418", "417"])).toEqual([
      417, 418, 419,
    ]);
  });

  it("refuses what is no issue number", () => {
    expect(() => citedObservations([], ["abc"])).toThrow("Not issue numbers");
  });
});

const messages = [
  {
    role: "user",
    created_at: "2026-11-24T13:28:36Z",
    parts: [{ type: "text", text: "Let's start." }],
  },
  {
    role: "assistant",
    created_at: "2026-11-24T13:28:49Z",
    parts: [
      { type: "reasoning", text: "thinking" },
      { type: "text", text: "Here is a task." },
      {
        type: "tool-ask",
        state: "output-available",
        input: { kcIds: ["k1", "k2"], prompt: "a) one\nb) two" },
      },
      {
        type: "tool-getTopic",
        state: "output-error",
        errorText: "not found",
        input: { topicId: "t1" },
      },
    ],
  },
  {
    role: "user",
    created_at: "2026-11-24T13:48:00Z",
    parts: [{ type: "text", text: "a) yes b) no" }],
  },
  {
    role: "assistant",
    created_at: "2026-11-24T13:48:12Z",
    parts: [{ type: "text", text: "Right." }],
  },
];

const calls = [
  {
    id: "aaaaaaaa1",
    traceName: "chat-reply",
    startTime: "2026-11-24T13:28:37Z",
  },
  {
    id: "bbbbbbbb2",
    traceName: "chat-reply",
    startTime: "2026-11-24T13:28:39Z",
  },
  {
    id: "tttttttt3",
    traceName: "chat-title",
    startTime: "2026-11-24T13:28:49Z",
  },
  {
    id: "cccccccc4",
    traceName: "chat-reply",
    startTime: "2026-11-24T13:48:02Z",
  },
];

describe("transcript", () => {
  const text = transcript(messages, calls).join("\n");

  it("names under each reply the reply calls made after the Student's message", () => {
    expect(text).toContain("13:28 AI (15 chars; calls aaaaaaaa bbbbbbbb):");
    expect(text).toContain("13:48 AI (6 chars; calls cccccccc):");
  });

  it("shows a Question in full with its KC count, and a failed tool call", () => {
    expect(text).toContain("  [ask, 2 KCs]\n    a) one\n    b) two");
    expect(text).toContain('  [getTopic] FAILED not found {"topicId":"t1"}');
  });

  it("shows each part of a Question and each part's grade unclipped", () => {
    const long = "x".repeat(600);
    const out = transcript(
      [
        {
          role: "assistant",
          created_at: "2026-11-24T13:28:49Z",
          parts: [
            {
              type: "tool-ask",
              input: {
                leadIn: "Lead",
                prompt: "The case.",
                parts: [
                  {
                    form: "choice",
                    kcId: "k1",
                    prompt: "Pick",
                    options: ["a", "b"],
                  },
                ],
              },
            },
            {
              type: "tool-getTopic",
              output: { kcs: [{ id: "k1", name: "Bonds" }] },
            },
            {
              type: "tool-grade",
              input: {
                help: "none",
                results: [{ position: 1, result: "partial", note: long }],
              },
            },
          ],
        },
      ],
      [],
    ).join("\n");
    expect(out).toContain("[ask, 1 parts]");
    expect(out).toContain("1. choice · Bonds");
    expect(out).toContain("options: a | b");
    expect(out).toContain(`part 1 partial: ${long}`);
  });

  it("leaves out reasoning", () => {
    expect(text).not.toContain("thinking");
  });
});

describe("trace", () => {
  const system = { role: "system", content: "You tutor." };
  const student = (text: string) => ({
    role: "user",
    parts: [{ type: "text", content: text }],
  });
  const answer = (name: string) => ({
    role: "assistant",
    parts: [{ type: "tool_call", name, arguments: {} }],
  });
  const result = (response: unknown) => ({
    role: "tool",
    parts: [{ type: "tool_call_response", response }],
  });
  const call = (
    id: string,
    startTime: string,
    messages: unknown[],
    output: unknown[],
  ) =>
    ({
      id,
      traceName: "chat-reply",
      model: "m",
      startTime,
      level: "DEFAULT",
      usage: { input: 10, output: 2 },
      cost: 0.001,
      input: JSON.stringify({ messages }),
      output: JSON.stringify(output),
    }) as unknown as Parameters<typeof trace>[1][number];
  const calls = [
    call(
      "cccc",
      "2026-11-30T13:11:59Z",
      [
        system,
        student("Let's start."),
        answer("getTopic"),
        result("Read the Topic"),
        student("<tutor-context>B</tutor-context> my answer"),
      ],
      [answer("grade")],
    ),
    call(
      "aaaa",
      "2026-11-30T13:02:53Z",
      [system, student("<tutor-context>A</tutor-context> Let's start.")],
      [answer("getTopic")],
    ),
    call(
      "bbbb",
      "2026-11-30T13:02:57Z",
      [
        system,
        student("<tutor-context>A</tutor-context> Let's start."),
        answer("getTopic"),
        result({ kcs: ["slides"] }),
      ],
      [answer("ask")],
    ),
  ];
  const text = trace("case-1", calls).join("\n");

  it("orders calls into replies and steps, the system prompt once", () => {
    expect(text).toMatch(
      /reply 1, step 1 · call aaaa[\s\S]*reply 1, step 2 · call bbbb[\s\S]*reply 2, step 1 · call cccc/,
    );
    expect(text.match(/You tutor\./g)).toHaveLength(1);
  });

  it("shows only what is new, and names what is sent differently", () => {
    expect(text.match(/Let's start\./g)).toHaveLength(1);
    expect(text).toContain('[result] {"kcs":["slides"]}');
    expect(text).toContain("message 1 (Student; its tutor context dropped)");
    expect(text).toContain("message 3 (tool result; now its step summary)");
    expect(text).toContain("<tutor-context>B</tutor-context> my answer");
  });

  it("renders a page with the tutor context folded and text escaped", () => {
    const html = traceHtml("case-1 · Finance", calls);
    expect(html).toContain('<a href="#reply-2">');
    expect(html).toContain("tutor context <span");
    expect(html).toContain('<div class="said">my answer</div>');
    expect(html).not.toContain("<tutor-context>");
    expect(html.match(/You tutor\./g)).toHaveLength(1);
  });
});
