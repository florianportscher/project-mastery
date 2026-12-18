import { addDays, daysBetween } from "@/lib/time-zone";

export type Verdict =
  "right" | "slip" | "with_help" | "wrong" | "open" | "untestable";

export type Level = "new" | "with_help" | "alone" | "kept";

/** What the levels read of a stored result. */
export type CountedResult = {
  kcId: string;
  verdict: Verdict;
  /** The Student's local day, YYYY-MM-DD. */
  day: string;
  disputed: boolean;
};

export type KcState = {
  level: Level;
  /** The day an Alone or Kept KC comes back; null for New and With help. */
  due: string | null;
  /**
   * What the next session brings for it: one short question about the spot
   * that needed help, or the KC again after a wrong answer.
   */
  followUp: "short" | "again" | null;
  /** Wrong verdicts in a row, the last ones counted. */
  wrongInARow: number;
  /** It can't be tested in writing. */
  untestable: boolean;
};

/** The gaps of a Kept KC, in days; the last one repeats. */
export const KEPT_GAPS = [3, 7, 14, 30];

const NEW_STATE: KcState = {
  level: "new",
  due: null,
  followUp: null,
  wrongInARow: 0,
  untestable: false,
};

/**
 * Every KC's level and date from its results, counted in the order given
 * (the order they came). A disputed result doesn't count. Right or slip moves
 * a KC up: New and With help to Alone, Alone to Kept on a later day, and Kept
 * to its next longer gap; both happen at most once a day. With help makes New
 * With help; others stay. Wrong moves one down, never below With help, and
 * New stays New. Alone comes back the next day, Kept after 3, 7, 14 and 30
 * days, but never later than half the time left until the exam. The first
 * right after help on an Alone or Kept KC answers that spot's short question:
 * the KC goes on with the level and date it had.
 */
export function kcStates(
  results: readonly CountedResult[],
  examDay: string | null = null,
): Map<string, KcState> {
  const states = new Map<string, KcState>();
  // Per KC: the day it last moved up, and its place in the Kept gaps.
  const stepped = new Map<string, { day: string; gap: number }>();

  const comesBack = (day: string, gap: number) => {
    const left = examDay ? daysBetween(day, examDay) : 0;
    const days = left > 0 ? Math.min(gap, Math.floor(left / 2)) : gap;
    return addDays(day, Math.max(1, days));
  };

  for (const { kcId, verdict, day, disputed } of results) {
    if (disputed) continue;
    const state = { ...(states.get(kcId) ?? NEW_STATE) };
    const step = stepped.get(kcId);

    switch (verdict) {
      case "right":
      case "slip": {
        const answersHelp =
          state.followUp === "short" &&
          (state.level === "alone" || state.level === "kept");
        state.followUp = null;
        state.wrongInARow = 0;
        if (answersHelp) break;
        if (state.level === "new" || state.level === "with_help") {
          state.level = "alone";
          state.due = comesBack(day, 1);
          stepped.set(kcId, { day, gap: -1 });
        } else if (step && day > step.day) {
          const gap = Math.min(step.gap + 1, KEPT_GAPS.length - 1);
          state.level = "kept";
          state.due = comesBack(day, KEPT_GAPS[gap]!);
          stepped.set(kcId, { day, gap });
        }
        break;
      }
      case "with_help":
        if (state.level === "new") state.level = "with_help";
        state.followUp = "short";
        state.wrongInARow = 0;
        break;
      case "wrong":
        if (state.level === "kept") {
          state.level = "alone";
          state.due = comesBack(day, 1);
          stepped.set(kcId, { day, gap: -1 });
        } else if (state.level === "alone") {
          state.level = "with_help";
          state.due = null;
        }
        state.followUp = "again";
        state.wrongInARow += 1;
        break;
      case "untestable":
        state.untestable = true;
        break;
      case "open":
        break;
    }
    states.set(kcId, state);
  }
  return states;
}

/**
 * The KCs a chapter taught that no task really tested yet: no verdict other
 * than open. Each is due the day after its chapter was read. `readOn`: the
 * day each KC's chapter was read.
 */
export function untestedDue(
  states: ReadonlyMap<string, KcState>,
  readOn: ReadonlyMap<string, string>,
): Map<string, string> {
  const due = new Map<string, string>();
  for (const [kcId, day] of readOn) {
    const state = stateOf(states, kcId);
    const tested =
      state.level !== "new" || state.followUp !== null || state.untestable;
    if (!tested) due.set(kcId, addDays(day, 1));
  }
  return due;
}

/** A KC's state, New when it has no results. */
export function stateOf(
  states: ReadonlyMap<string, KcState>,
  kcId: string,
): KcState {
  return states.get(kcId) ?? NEW_STATE;
}
