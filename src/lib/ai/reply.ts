import {
  APICallError,
  InvalidToolInputError,
  NoSuchToolError,
  RetryError,
} from "ai";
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
 * What the Student reads above a Question card: the `leadIn` of its `ask`
 * call, also while the call streams in. "" for any other part, and for a
 * failed call, whose retry brings its own.
 */
export function leadInText(part: ReplyPart): string {
  if (part.type !== "tool-ask" || part.state === "output-error") return "";
  const input = part.input as { leadIn?: unknown } | null | undefined;
  return typeof input?.leadIn === "string" ? input.leadIn : "";
}

/** A message's text as the Student reads it, lead-ins included. */
export function messageText(parts: readonly ReplyPart[]): string {
  return parts.reduce((text, part) => {
    if (part.type === "text" && typeof part.text === "string") {
      return text + part.text;
    }
    const leadIn = leadInText(part);
    if (leadIn === "") return text;
    return text === "" ? leadIn : `${text}\n\n${leadIn}`;
  }, "");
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
