import { getToolName, isToolUIPart, type UIMessageChunk } from "ai";
import type { ChatUIMessage } from "@/features/chat/types";

/**
 * A part's expected answer is shown once the part is graded, and `grade`'s
 * result carries it then (#534). Until then the Student's client must not
 * hold it, so the `ask` input it sits in is cut down on its way there. The
 * stored messages, and the model's history, keep it.
 */

/** `input` of an `ask` call without the `expected` of its parts. */
function withoutExpected(input: unknown): unknown {
  if (typeof input !== "object" || input === null) return input;
  const record = input as Record<string, unknown>;
  if (!Array.isArray(record.parts)) return input;
  return {
    ...record,
    parts: record.parts.map((part) => {
      if (typeof part !== "object" || part === null) return part;
      return Object.fromEntries(
        Object.entries(part).filter(([key]) => key !== "expected"),
      );
    }),
  };
}

/** The messages for the client: no `ask` call holds an expected answer. */
export function hideExpected(messages: ChatUIMessage[]): ChatUIMessage[] {
  return messages.map((message) => ({
    ...message,
    parts: message.parts.map((part) =>
      isToolUIPart(part) && getToolName(part) === "ask"
        ? { ...part, input: withoutExpected(part.input) }
        : part,
    ) as ChatUIMessage["parts"],
  }));
}

/**
 * A reply's chunks for the client, as `hideExpected` does for its messages:
 * an `ask` call's input text is dropped as it streams, and its complete
 * input comes without the expected answers.
 */
export function hideExpectedInStream(
  chunks: ReadableStream<UIMessageChunk>,
): ReadableStream<UIMessageChunk> {
  const asks = new Set<string>();
  return chunks.pipeThrough(
    new TransformStream<UIMessageChunk, UIMessageChunk>({
      transform(chunk, controller) {
        if (chunk.type === "tool-input-start" && chunk.toolName === "ask") {
          asks.add(chunk.toolCallId);
        }
        if (chunk.type === "tool-input-delta" && asks.has(chunk.toolCallId)) {
          return;
        }
        if (
          (chunk.type === "tool-input-available" ||
            chunk.type === "tool-input-error") &&
          chunk.toolName === "ask"
        ) {
          controller.enqueue({ ...chunk, input: withoutExpected(chunk.input) });
          return;
        }
        controller.enqueue(chunk);
      },
    }),
  );
}
