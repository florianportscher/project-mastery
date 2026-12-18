import { kcStates, type KcState, type Verdict } from "@/features/plan";

/** A stored result as the levels read it, with its id. */
export type ReplayResult = {
  id: string;
  kcId: string;
  verdict: Verdict;
  day: string;
  disputed: boolean;
};

/** A KC's level and date before and after one result. */
export type LevelChange = {
  before: Pick<KcState, "level" | "due">;
  after: Pick<KcState, "level" | "due">;
};

const NEW = { level: "new", due: null } as const;

/**
 * How each wanted result moved its KC. `results` are all the Course's
 * results in stored order; they are replayed up to each wanted one.
 */
export function levelChanges(
  results: readonly ReplayResult[],
  wanted: ReadonlySet<string>,
  examDay: string | null,
): Map<string, LevelChange> {
  const changes = new Map<string, LevelChange>();
  results.forEach((result, i) => {
    if (!wanted.has(result.id)) return;
    const at = (n: number) => {
      const state = kcStates(results.slice(0, n), examDay).get(result.kcId);
      return state ? { level: state.level, due: state.due } : NEW;
    };
    changes.set(result.id, { before: at(i), after: at(i + 1) });
  });
  return changes;
}
