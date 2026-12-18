import { stateOf, type KcState } from "@/features/plan/domain/levels";
import type { PlanInput } from "@/features/plan/domain/priority";
import { addDays } from "@/lib/time-zone";

/** At most this many KCs share one task. */
export const KCS_PER_TASK = 4;
/** A session brings at most this many tasks from earlier days. */
export const TASKS_PER_SESSION = 5;
/** A KC due within this many days comes along. */
export const COMES_ALONG_DAYS = 3;

export type MixInput = Pick<
  PlanInput,
  "kcs" | "prerequisites" | "exercises"
> & {
  today: string;
  /** The plan's order with each KC's Priority; KCs left out are missing. */
  order: ReadonlyArray<{ kcId: string; priority: number }>;
  states: ReadonlyMap<string, KcState>;
  /** KCs due today whatever their date, such as one that needs another look. */
  alsoDue?: ReadonlySet<string>;
};

/**
 * The tasks from earlier days, each a group of KCs: up to four that are due
 * and belong together (they share an Exercise, a Topic or a Prerequisite),
 * filled up with related ones due within three days. At most five, the
 * highest Priority first, then plan order.
 */
export function mixDueKcs(input: MixInput): string[][] {
  const soon = addDays(input.today, COMES_ALONG_DAYS);
  const dueBy = (day: string) =>
    input.order
      .filter(({ kcId }) => {
        const state = stateOf(input.states, kcId);
        if (state.untestable) return false;
        if (input.alsoDue?.has(kcId)) return true;
        return state.due !== null && state.due <= day;
      })
      .toSorted((a, b) => b.priority - a.priority)
      .map(({ kcId }) => kcId);
  const due = dueBy(input.today);
  const along = dueBy(soon).filter((id) => !due.includes(id));
  const related = relations(input);

  const groups: string[][] = [];
  const used = new Set<string>();
  for (const seed of due) {
    if (groups.length === TASKS_PER_SESSION) break;
    if (used.has(seed)) continue;
    const group = [seed];
    used.add(seed);
    for (const id of [...due, ...along]) {
      if (group.length === KCS_PER_TASK) break;
      if (used.has(id) || !group.some((kc) => related.get(kc)?.has(id)))
        continue;
      group.push(id);
      used.add(id);
    }
    groups.push(group);
  }
  return groups;
}

/** A chapter's tasks test at most this many KCs each. */
export const KCS_PER_CHAPTER_TASK = 2;

/**
 * A chapter's KCs as tasks, in their order: each with the next KC that
 * belongs to it (as in `mixDueKcs`), at most two each and `most` tasks.
 * What doesn't fit stays untested and comes back as `untestedDue` says.
 */
export function groupChapterKcs(
  input: Pick<PlanInput, "kcs" | "prerequisites" | "exercises">,
  kcIds: readonly string[],
  most: number,
): string[][] {
  const related = relations(input);
  const groups: string[][] = [];
  const used = new Set<string>();
  for (const seed of kcIds) {
    if (groups.length >= most) break;
    if (used.has(seed)) continue;
    const group = [seed];
    used.add(seed);
    for (const id of kcIds) {
      if (group.length === KCS_PER_CHAPTER_TASK) break;
      if (!used.has(id) && related.get(seed)?.has(id)) {
        group.push(id);
        used.add(id);
      }
    }
    groups.push(group);
  }
  return groups;
}

/** For each KC, those it shares an Exercise, a Topic or a Prerequisite with. */
function relations(
  input: Pick<PlanInput, "kcs" | "prerequisites" | "exercises">,
): Map<string, Set<string>> {
  const related = new Map<string, Set<string>>();
  const link = (ids: readonly string[]) => {
    for (const a of ids)
      for (const b of ids) {
        if (a === b) continue;
        related.set(a, (related.get(a) ?? new Set()).add(b));
      }
  };
  for (const exercise of input.exercises) link(exercise.kcIds);
  const byTopic = new Map<string, string[]>();
  for (const kc of input.kcs)
    for (const topicId of kc.topicIds)
      byTopic.set(topicId, [...(byTopic.get(topicId) ?? []), kc.id]);
  for (const ids of byTopic.values()) link(ids);
  // One needs the other, or both need the same one.
  const byPrerequisite = new Map<string, string[]>();
  for (const { from, to } of input.prerequisites) {
    link([from, to]);
    byPrerequisite.set(from, [...(byPrerequisite.get(from) ?? []), to]);
  }
  for (const ids of byPrerequisite.values()) link(ids);
  return related;
}
