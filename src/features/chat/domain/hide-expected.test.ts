import type { UIMessageChunk } from "ai";
import { expect, test } from "vitest";
import type { ChatUIMessage } from "@/features/chat/types";
import { hideExpected, hideExpectedInStream } from "./hide-expected";

const input = {
  leadIn: "",
  prompt: "Case.",
  parts: [{ expected: ["Secret."], prompt: "Q?", form: "short" }],
};

test("an ask call's input reaches the client without expected", () => {
  const messages = [
    {
      id: "m1",
      role: "assistant",
      parts: [
        {
          type: "tool-ask",
          toolCallId: "c1",
          state: "output-available",
          input,
          output: { questionId: "q1" },
        },
      ],
    },
  ] as ChatUIMessage[];
  const text = JSON.stringify(hideExpected(messages));
  expect(text).toContain("Q?");
  expect(text).not.toContain("Secret.");
});

test("a streamed ask call loses its input text and its expected", async () => {
  const chunks: UIMessageChunk[] = [
    { type: "tool-input-start", toolCallId: "c1", toolName: "ask" },
    { type: "tool-input-delta", toolCallId: "c1", inputTextDelta: "Secret." },
    { type: "tool-input-available", toolCallId: "c1", toolName: "ask", input },
    { type: "tool-input-start", toolCallId: "c2", toolName: "grade" },
    { type: "tool-input-delta", toolCallId: "c2", inputTextDelta: "{}" },
  ];
  const out = hideExpectedInStream(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    }),
  );
  const seen: UIMessageChunk[] = [];
  for await (const chunk of out) seen.push(chunk);
  expect(seen.map(({ type }) => type)).toEqual([
    "tool-input-start",
    "tool-input-available",
    "tool-input-start",
    "tool-input-delta",
  ]);
  expect(JSON.stringify(seen)).not.toContain("Secret.");
});
