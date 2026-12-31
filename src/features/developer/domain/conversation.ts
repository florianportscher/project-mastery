import type { CallRecord, Conversation } from "@/features/developer/types";
import { sentMessages, type SentMessage } from "@/lib/ai/recorded-call";
import { spanText } from "@/lib/run-story";

const time = (at: string) => new Date(at).getTime();

/**
 * How long a conversation worked: its calls, and the tools between them. What
 * lay between two calls for another reason, such as the Student's next
 * message, doesn't count.
 */
export function workedText(calls: readonly CallRecord[]): string {
  if (calls.some(({ finishedAt }) => finishedAt === null)) {
    return "not finished";
  }
  const ms = calls.reduce((sum, call, index) => {
    const before = calls[index - 1];
    const tools =
      before?.finishReason === "tool-calls"
        ? Math.max(0, time(call.startedAt) - time(before.finishedAt!))
        : 0;
    return sum + tools + time(call.finishedAt!) - time(call.startedAt);
  }, 0);
  return spanText(ms / 1000);
}

/** The tools that were asked for: "open 2 times, python once". */
export const toolsText = (tools: readonly string[]) =>
  [...Map.groupBy(tools, (tool) => tool)]
    .map(
      ([tool, uses]) =>
        `${tool} ${uses.length === 1 ? "once" : `${uses.length} times`}`,
    )
    .join(", ");

export type Turn = Conversation["calls"][number] & {
  /** What this call was sent that no call before it was. */
  added: SentMessage[];
  /** What its tools gave, by the ids of their calls, as a later call got it. */
  results: Map<string, SentMessage["parts"][number] & { kind: "tool-result" }>;
};

/** The calls of a conversation, each with only what is new in it. */
export function turnsOf({ calls }: Conversation): Turn[] {
  const news = calls.map((each) => ({
    ...each,
    messages: each.contents
      ? sentMessages(each.contents.request).slice(each.known)
      : [],
  }));
  return news.map(({ messages, ...each }) => ({
    ...each,
    // The first call has nothing before it that could show a tool's result.
    added:
      each.after === null
        ? messages
        : messages.filter(({ role }) => role !== "tool"),
    results: new Map(
      news
        .filter(({ after, again }) => after === each.call.id && !again)
        .flatMap(({ messages: later }) => later)
        .flatMap(({ parts }) => parts)
        .flatMap((part) =>
          part.kind === "tool-result" ? [[part.id, part] as const] : [],
        ),
    ),
  }));
}
