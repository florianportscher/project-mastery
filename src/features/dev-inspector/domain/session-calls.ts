import type { DevCall } from "@/features/dev-inspector/types";

export type CallTotals = { calls: number; failed: number; cost: number | null };

/** The calls whose metadata names the session, its chapter or one of its tasks. */
export function callsOfSession(
  session: {
    id: string;
    chapterId: string | null;
    taskIds: readonly string[];
  },
  calls: readonly DevCall[],
): DevCall[] {
  const ids = new Set([
    session.id,
    ...(session.chapterId ? [session.chapterId] : []),
    ...session.taskIds,
  ]);
  return calls.filter((call) => call.refs.some((r) => ids.has(r)));
}

/**
 * Each session's calls: the traced calls whose metadata names the session,
 * its chapter or one of its tasks (`refs`). The cost is null when no call of
 * the session has one.
 */
export function sessionCallTotals(
  sessions: ReadonlyArray<{
    id: string;
    chapterId: string | null;
    taskIds: readonly string[];
  }>,
  calls: readonly DevCall[],
): Map<string, CallTotals> {
  return new Map(
    sessions.map((session) => {
      const own = callsOfSession(session, calls);
      const priced = own.filter((call) => call.cost !== null);
      return [
        session.id,
        {
          calls: own.length,
          failed: own.filter((call) => call.level === "ERROR").length,
          cost:
            priced.length === 0
              ? null
              : priced.reduce((sum, call) => sum + call.cost!, 0),
        },
      ];
    }),
  );
}
