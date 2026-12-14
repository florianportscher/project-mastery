import { isToolUIPart } from "ai";
import type { BriefUIMessage } from "@/features/brief/types";

/**
 * The conversation as the model reads it: without the tool calls. The
 * instructions already hold everything stored, and the model copies the
 * references of its earlier calls, which may mean something else by now.
 * A message with nothing else left is dropped. The stored conversation
 * stays as it is.
 */
export function historyForModel(messages: BriefUIMessage[]): BriefUIMessage[] {
  return messages
    .map((message) => ({
      ...message,
      parts: message.parts.filter((part) => !isToolUIPart(part)),
    }))
    .filter(({ parts }) => parts.length > 0);
}
