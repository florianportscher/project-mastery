/**
 * How long a model call made by a workflow step may take, and when a step
 * may still start one. A Vercel function ends after 300 seconds, so a step
 * starts no call, first or retry, that could run past STEP_LIMIT_MS.
 */

export const CALL_TIMEOUT_MS = 170_000;

/** How long a step may run, with a margin under Vercel's 300 seconds. */
const STEP_LIMIT_MS = 290_000;

/**
 * Whether a step that started at `stepStartedAt` (from `Date.now()`) may
 * start a call with this time limit now: one that times out still ends
 * before STEP_LIMIT_MS.
 */
export function callFits(
  stepStartedAt: number,
  timeoutMs = CALL_TIMEOUT_MS,
  now = Date.now(),
): boolean {
  return now - stepStartedAt + timeoutMs < STEP_LIMIT_MS;
}

export class CallTimeoutError extends Error {
  constructor(traceName: string) {
    super(`The ${traceName} call timed out.`);
    this.name = "CallTimeoutError";
  }
}

/**
 * Whether `error` is the AI SDK's abort for a passed `timeout`: a
 * `TimeoutError`, as `AbortSignal.timeout` gives, possibly as the cause.
 */
export function isTimeoutError(error: unknown): boolean {
  for (let cause = error, depth = 0; cause && depth < 4; depth += 1) {
    if (cause instanceof Error || cause instanceof DOMException) {
      if (cause.name === "TimeoutError") return true;
      cause = (cause as { cause?: unknown }).cause;
    } else return false;
  }
  return false;
}
