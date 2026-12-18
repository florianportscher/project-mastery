import type { DevCall } from "@/features/dev-inspector/types";

export type CallTotals = { calls: number; failed: number; cost: number | null };

/** What ties a Course's calls to one of its sessions. */
export type SessionRefs = {
  id: string;
  chapterId: string | null;
  taskIds: readonly string[];
  startedAt: string;
  finishedAt: string | null;
  /** Whether the Student started it with a question or photo of their own. */
  own: boolean;
};

const HALF_HOUR = 30 * 60_000;

/**
 * The calls of a session: those whose metadata names it, its chapter or one
 * of its tasks. Two calls carry only the Course's id and go by time: `graph`
 * while the session ran, and `own-start` as the last one before a session
 * that began with something of the Student's own.
 */
export function callsOfSession(
  session: SessionRefs,
  calls: readonly DevCall[],
): DevCall[] {
  const ids = new Set([
    session.id,
    ...(session.chapterId ? [session.chapterId] : []),
    ...session.taskIds,
  ]);
  const start = Date.parse(session.startedAt);
  const end = session.finishedAt ? Date.parse(session.finishedAt) : Infinity;
  const time = (call: DevCall) => Date.parse(call.startTime);
  const ownStart = session.own
    ? calls.findLast(
        (call) =>
          call.name === "own-start" &&
          time(call) <= start &&
          time(call) >= start - HALF_HOUR,
      )
    : undefined;
  return calls.filter(
    (call) =>
      call.refs.some((r) => ids.has(r)) ||
      call === ownStart ||
      (call.name === "graph" && time(call) >= start && time(call) <= end),
  );
}

/**
 * The totals of a session's calls (`callsOfSession`). The cost is null when
 * no call has one.
 */
export function callTotals(calls: readonly DevCall[]): CallTotals {
  const priced = calls.filter((call) => call.cost !== null);
  return {
    calls: calls.length,
    failed: calls.filter((call) => call.level === "ERROR").length,
    cost:
      priced.length === 0
        ? null
        : priced.reduce((sum, call) => sum + call.cost!, 0),
  };
}
