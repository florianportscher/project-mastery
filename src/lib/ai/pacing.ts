import "server-only";
import { getAiEnv } from "@/lib/ai/env";

/** When the next call of each pace may start, by the calls it leaves free. */
const nextStartAt = new Map<number, number>();

/**
 * Waits until a workflow's model call may start: with `AI_RPM` set, calls
 * start 60 / (AI_RPM - leaveFree) seconds apart, so the rate limit of the
 * free credit (5 requests per minute) is not met. Background work leaves
 * some calls of each minute free for a Student who waits (`leaveFree`); with
 * AI_RPM=5 and 2 left free, its calls start 20 seconds apart. Unset, it
 * returns at once. Calls that ask together are given consecutive slots. The
 * pace holds within one server instance and for each `leaveFree` alone; a
 * limit met anyway, such as from a second workflow on the same key, stays
 * with the wait after a rate limit. It returns the milliseconds waited, so a
 * caller can take them off the call's time limit.
 */
export async function paceCall(leaveFree = 0): Promise<number> {
  const rpm = getAiEnv().AI_RPM;
  if (!rpm) return 0;
  const startAt = Math.max(Date.now(), nextStartAt.get(leaveFree) ?? 0);
  nextStartAt.set(leaveFree, startAt + 60_000 / Math.max(1, rpm - leaveFree));
  const waitMs = startAt - Date.now();
  if (waitMs <= 0) return 0;
  await new Promise((resolve) => setTimeout(resolve, waitMs));
  return waitMs;
}
