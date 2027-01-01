import {
  answerParts,
  requestSettings,
  sentMessages,
  type ContentPart,
} from "@/lib/ai/recorded-call";
import type { Json } from "@/lib/supabase/database.types";

/**
 * Which calls of a run are one conversation. Nothing stores it: a call goes
 * on from an earlier one when it was sent the same messages, then the answer
 * to them, then something new.
 */

export type StoredCall = {
  id: string;
  task: string;
  startedAt: string;
  finishedAt: string | null;
  /** Null when what the call held was deleted. */
  contents: { request: Json; response: Json | null } | null;
};

export type ConversationCall = {
  id: string;
  /** The call it goes on from or repeats; null for the first. */
  after: string | null;
  /** Whether it was sent just the same as that one, once more. */
  again: boolean;
  /** How many of its messages that call already had, with its answer. */
  known: number;
};

/**
 * With which call each one's work began, by their ids. Unlike a conversation,
 * the same request sent once more begins new work.
 */
export function openingsOf(
  conversations: readonly ConversationCall[][],
): Map<string, string> {
  const openings = new Map<string, string>();
  for (const { id, after, again } of conversations.flat()) {
    openings.set(id, (!again && after && openings.get(after)) || id);
  }
  return openings;
}

/** So long after a call ended, the same one is new work and no second try. */
const RETRY_MS = 10 * 60_000;

/** What identifies an answer, in its own record and as a later message. */
const replyKey = (parts: readonly ContentPart[]) =>
  JSON.stringify(
    parts.flatMap((part) => {
      if (part.kind === "text") return part.text.trim() || [];
      return part.kind === "tool-call" ? { tool: part.id || part.name } : [];
    }),
  );

const time = (at: string) => new Date(at).getTime();

type Known = {
  call: StoredCall;
  answer: string | null;
  conversation: ConversationCall[];
};

/** The conversations of some calls, in the order they began. */
export function conversationsOf(
  calls: readonly StoredCall[],
): ConversationCall[][] {
  const conversations: ConversationCall[][] = [];
  /** The calls so far by what they were sent. */
  const sentBefore = new Map<string, Known[]>();
  // Long texts come again in each call, so they are compared by a number.
  const numbers = new Map<string, number>();
  const numberOf = (text: string) => {
    const number = numbers.get(text) ?? numbers.size;
    numbers.set(text, number);
    return number;
  };

  for (const call of calls.toSorted(
    (a, b) => time(a.startedAt) - time(b.startedAt),
  )) {
    const messages = call.contents ? sentMessages(call.contents.request) : [];
    const keys = messages.map(({ role, parts }) =>
      numberOf(
        `${role} ${JSON.stringify(parts.filter(({ kind }) => kind !== "reasoning"))}`,
      ),
    );
    /** The calls that were sent just the first `count` of the messages. */
    const sentFirst = (count: number) =>
      sentBefore.get(`${call.task} ${keys.slice(0, count).join()}`) ?? [];

    const isRetry = (before: Known) => {
      const { startedAt, finishedAt } = before.call;
      const since = time(call.startedAt) - time(finishedAt ?? startedAt);
      // A second try at an opening goes on only when nothing else came after.
      const isOpen =
        before.conversation.at(-1)!.id === before.call.id ||
        messages.some(({ role }) => role === "assistant");
      return since >= 0 && since <= RETRY_MS && isOpen;
    };
    const goesOn = (): ConversationCall & { from: Known | null } => {
      const same = messages.length > 0 && sentFirst(keys.length);
      const repeated = same && same.findLast(isRetry);
      if (repeated) {
        return {
          id: call.id,
          after: repeated.call.id,
          again: true,
          known: keys.length,
          from: repeated,
        };
      }
      for (let count = keys.length - 1; count > 0; count--) {
        if (messages[count]!.role !== "assistant") continue;
        const answer = replyKey(messages[count]!.parts);
        const from = sentFirst(count).findLast(
          (before) => before.answer === answer,
        );
        if (from) {
          return {
            id: call.id,
            after: from.call.id,
            again: false,
            known: count + 1,
            from,
          };
        }
      }
      return { id: call.id, after: null, again: false, known: 0, from: null };
    };

    const { from, ...own } = goesOn();
    const conversation = from?.conversation ?? [];
    if (!from) conversations.push(conversation);
    conversation.push(own);
    if (messages.length === 0) continue;
    const { request, response } = call.contents!;
    const parts = answerParts(response, {
      ...requestSettings(request),
      // As text, which is how a later message repeats it.
      structured: false,
    });
    const key = `${call.task} ${keys.join()}`;
    sentBefore.set(key, [
      ...(sentBefore.get(key) ?? []),
      {
        call,
        answer: parts.length > 0 ? replyKey(parts) : null,
        conversation,
      },
    ]);
  }
  return conversations;
}
