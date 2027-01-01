import type { CallRecord, Conversation } from "@/features/developer/types";
import {
  answerParts,
  sentMessages,
  type ContentPart,
  type SentMessage,
} from "@/lib/ai/recorded-call";
import { counted, LONGEST_GAP, spanText } from "@/lib/run-story";

const time = (at: string) => new Date(at).getTime();

/**
 * How long the calls worked that ended, with the tools between them. What is
 * no work is named beside it: a call without an end, and a gap too long for a
 * tool. The time until the Student's next message is left to the run's story.
 */
export function workedText(calls: readonly CallRecord[]): string {
  let worked = 0;
  let paused = 0;
  calls.forEach((call, index) => {
    const before = calls[index - 1];
    if (before?.finishReason === "tool-calls" && before.finishedAt) {
      const gap = Math.max(0, time(call.startedAt) - time(before.finishedAt));
      if (gap <= LONGEST_GAP * 1000) worked += gap;
      else paused += gap;
    }
    if (call.finishedAt) worked += time(call.finishedAt) - time(call.startedAt);
  });
  const open = calls.filter(({ finishedAt }) => finishedAt === null).length;
  if (open === calls.length) return "not finished";
  return [
    spanText(worked / 1000),
    ...(open > 0 ? [`${counted(open, "call")} not finished`] : []),
    ...(paused > 0 ? [`and a pause of ${spanText(paused / 1000)}`] : []),
  ].join(", ");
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

type Result = ContentPart & { kind: "tool-result" };
const isResult = (part: ContentPart): part is Result =>
  part.kind === "tool-result";

/**
 * The calls of a conversation, each with only what is new in it. A tool's
 * result stands under the answer that asked for it; one that can't, because
 * that call's contents are gone, stays where it was sent.
 */
export function turnsOf({ calls }: Conversation): Turn[] {
  const news = calls.map((each) => ({
    ...each,
    messages: each.contents
      ? sentMessages(each.contents.request).slice(each.known)
      : [],
  }));
  /** The results that stand under a call's answer. */
  const shownUnder = new Map(
    news.map(({ call, contents }) => {
      const answer = answerParts(contents?.response ?? null, {
        structured: false,
      });
      const asked = new Set(
        answer.flatMap((part) =>
          part.kind === "tool-call" && part.id ? part.id : [],
        ),
      );
      const later = news
        .filter(({ after, again }) => after === call.id && !again)
        .flatMap(({ messages }) => messages)
        .flatMap(({ parts }) => parts);
      return [
        call.id,
        new Map(
          // What the answer holds itself comes last, since it is shown.
          [...later, ...answer]
            .filter(isResult)
            .filter(({ id }) => asked.has(id))
            .map((part) => [part.id, part]),
        ),
      ];
    }),
  );
  return news.map(({ messages, ...each }) => {
    const shown = each.after === null ? null : shownUnder.get(each.after);
    const isShown = (part: ContentPart) =>
      isResult(part) &&
      JSON.stringify(shown?.get(part.id)?.output) ===
        JSON.stringify(part.output);
    return {
      ...each,
      added: messages.flatMap((message) => {
        const parts = message.parts.filter((part) => !isShown(part));
        return parts.length === 0 && message.parts.length > 0
          ? []
          : [{ ...message, parts }];
      }),
      results: shownUnder.get(each.call.id)!,
    };
  });
}
