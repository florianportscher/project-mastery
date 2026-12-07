import { expect, it } from "vitest";
import { trace } from "./case-trace";

const ask = (args: unknown) =>
  ({
    id: "aaaa",
    traceName: "chat-reply",
    model: "m",
    startTime: "2026-11-30T13:00:00Z",
    level: "DEFAULT",
    usage: { input: 10, output: 2 },
    cost: 0.001,
    input: JSON.stringify({
      messages: [{ role: "user", parts: [{ type: "text", content: "Hi" }] }],
    }),
    output: JSON.stringify([
      {
        role: "assistant",
        parts: [{ type: "tool_call", name: "ask", arguments: args }],
      },
    ]),
  }) as unknown as Parameters<typeof trace>[1][number];

it("shows an ask call's leadIn and prompt as text with their line breaks", () => {
  const args = {
    leadIn: "First line.\nSecond line.",
    prompt: "A case.",
    parts: [],
  };
  for (const given of [args, JSON.stringify(args)]) {
    const text = trace("case-1", [ask(given)]).join("\n");
    expect(text).toContain("leadIn:\n  First line.\n  Second line.");
    expect(text).toContain("prompt:\n  A case.");
    expect(text).not.toContain("\\n");
  }
});
