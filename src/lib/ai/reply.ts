import {
  APICallError,
  InvalidToolInputError,
  NoSuchToolError,
  RetryError,
} from "ai";
import type { ZodType } from "zod";
import { gatewayRateLimitWaitMs } from "@/lib/ai/rate-limit";

/**
 * Pieces every streamed reply shares, in a Chat and in the Brief: the text of
 * a message and the error the Student sees when a reply fails.
 */

type ReplyPart = {
  type: string;
  text?: unknown;
  state?: unknown;
  input?: unknown;
};

/**
 * What the Student reads above a Question card, per part of a message: the
 * `leadIn` of an `ask` call, also while the call streams in. "" for any
 * other part, and for a failed call that a later `ask` retries, as the retry
 * brings its own. A failed call without a retry keeps its lead-in, which can
 * hold the feedback on an answer already graded.
 */
export function leadInTexts(parts: readonly ReplyPart[]): string[] {
  return parts.map((part, index) => {
    if (part.type !== "tool-ask") return "";
    const retried =
      part.state === "output-error" &&
      parts.slice(index + 1).some(({ type }) => type === "tool-ask");
    if (retried) return "";
    const input = part.input as { leadIn?: unknown } | null | undefined;
    return typeof input?.leadIn === "string" ? input.leadIn : "";
  });
}

/** A message's text as the Student reads it, lead-ins included. */
export function messageText(parts: readonly ReplyPart[]): string {
  const leadIns = leadInTexts(parts);
  let text = "";
  for (const [index, part] of parts.entries()) {
    if (part.type === "text" && typeof part.text === "string") {
      text += part.text;
      continue;
    }
    const leadIn = leadIns[index] ?? "";
    if (leadIn !== "") text = text === "" ? leadIn : `${text}\n\n${leadIn}`;
  }
  return text;
}

/**
 * A stored message's text parts and lead-ins, each on its own, in order;
 * none for parts that are no array.
 */
export function textPieces(parts: unknown): string[] {
  if (!Array.isArray(parts)) return [];
  const stored = parts as ReplyPart[];
  const leadIns = leadInTexts(stored);
  return stored.flatMap((part, index) => {
    if (part.type === "text" && typeof part.text === "string") {
      return [part.text];
    }
    const leadIn = leadIns[index] ?? "";
    return leadIn === "" ? [] : [leadIn];
  });
}

/**
 * Whether a failed model call met a rate limit: a 429 `APICallError`, also
 * inside a `RetryError` when the call was retried, or AI Gateway's own
 * per-minute limit, which is no `APICallError`.
 */
function isRateLimited(error: unknown): boolean {
  if (RetryError.isInstance(error)) return isRateLimited(error.lastError);
  if (APICallError.isInstance(error)) return error.statusCode === 429;
  return gatewayRateLimitWaitMs(error) !== null;
}

/** A tool call the model got wrong, as the AI SDK names it in a string. */
const TOOL_CALL_ERROR = /^AI_(InvalidToolInputError|NoSuchToolError): /;

/** What the Student sees when a reply ends with nothing to show. */
export const emptyReplyMessage = "The AI sent no answer. Try again.";

/**
 * The error the Student sees when a reply fails mid-stream. A tool call the
 * model got wrong keeps its own message: it is stored as the tool's error and
 * tells the model what to fix on the next step and the next turn.
 */
export function replyErrorMessage(error: unknown): string {
  if (InvalidToolInputError.isInstance(error)) return error.message;
  if (NoSuchToolError.isInstance(error)) return error.message;
  // The AI SDK hands an invalid call's error to `onError` a second time as a
  // string, for the call's own part (`tool-error` from `streamText`).
  if (typeof error === "string" && TOOL_CALL_ERROR.test(error)) return error;
  return isRateLimited(error)
    ? "The AI is busy right now. Please try again in a moment."
    : "The AI could not reply. Please try again.";
}

/** A refusal: a plain-text response, which `useChat` shows as the error message. */
export function refuse(status: number, message: string) {
  return new Response(message, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

/**
 * The request's JSON body parsed with `schema`, or the 400 refusal for the
 * first problem.
 */
export async function parseRequest<T>(
  request: Request,
  schema: ZodType<T>,
): Promise<{ data: T } | { refusal: Response }> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (parsed.success) return { data: parsed.data };
  return {
    refusal: refuse(400, parsed.error.issues[0]?.message ?? "Invalid request."),
  };
}
