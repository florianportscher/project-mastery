import {
  computePriorities,
  countedFrom,
  leftOutKcIds,
  type Counted,
  type KcPriority,
  type PlanInput,
} from "@/features/plan/domain/priority";

export type PlanEntry = KcPriority & {
  kcId: string;
  name: string;
  learned: boolean;
};

/** Where the Student's goal falls in the order. */
type GoalLine = {
  /** The line lies after this many entries. */
  after: number;
  /** The share of the exam, in percent. */
  share: number;
  /** Whether the share is the app's own guess from the goal. */
  guessed: boolean;
};

export type Plan = {
  /** What to learn, in order: the highest Priority first. */
  entries: PlanEntry[];
  /** What the Brief leaves out, in map order. */
  leftOut: Array<{ kcId: string; name: string }>;
  learned: number;
  total: number;
  /** Null when there is nothing to draw it on. */
  goalLine: GoalLine | null;
  /** What the Priorities were counted from. */
  counted: Counted;
};

export const GOAL_SHARE = { pass: 70, good_grade: 90, master_everything: 100 };

/**
 * The Course's plan: each KC's Priority, the order (the highest Priority
 * first with its missing Prerequisites before it; among equals more old-exam
 * Exercises, then more other ones, then map order) and the goal's line.
 */
export function buildPlan(input: PlanInput): Plan {
  const leftOut = leftOutKcIds(input);
  const priorities = computePriorities(input, leftOut);
  const learned = input.learned ?? new Set<string>();
  const index = new Map(input.kcs.map((kc, i) => [kc.id, i]));
  const names = new Map(input.kcs.map((kc) => [kc.id, kc.name]));
  const included = input.kcs.filter((kc) => priorities.has(kc.id));

  const byRank = (a: string, b: string) => {
    const [pa, pb] = [priorities.get(a)!, priorities.get(b)!];
    return (
      pb.priority - pa.priority ||
      pb.oldExamTasks - pa.oldExamTasks ||
      pb.otherTasks - pa.otherTasks ||
      index.get(a)! - index.get(b)!
    );
  };
  const before = new Map<string, string[]>();
  for (const { from, to } of input.prerequisites) {
    if (priorities.has(from) && priorities.has(to))
      before.set(to, [...(before.get(to) ?? []), from]);
  }
  const order: string[] = [];
  const placed = new Set<string>();
  const place = (id: string) => {
    if (placed.has(id)) return;
    placed.add(id);
    for (const need of (before.get(id) ?? []).toSorted(byRank)) place(need);
    order.push(id);
  };
  for (const id of included.map((kc) => kc.id).toSorted(byRank)) place(id);

  const entries = order.map((kcId): PlanEntry => {
    return {
      kcId,
      name: names.get(kcId)!,
      ...priorities.get(kcId)!,
      learned: learned.has(kcId),
    };
  });
  return {
    entries,
    leftOut: input.kcs
      .filter((kc) => leftOut.has(kc.id))
      .map((kc) => ({ kcId: kc.id, name: kc.name })),
    learned: entries.filter((entry) => entry.learned).length,
    total: entries.length,
    goalLine: goalLine(input, entries, before),
    counted: countedFrom(input),
  };
}

/**
 * The line lies after the goal's share of the KCs that old exams test and
 * their Prerequisites, or of all KCs without old exams.
 */
function goalLine(
  input: PlanInput,
  entries: PlanEntry[],
  before: ReadonlyMap<string, string[]>,
): GoalLine | null {
  const tested = entries.filter((entry) => entry.oldExamTasks > 0);
  const base = new Set(
    tested.length > 0 ? tested.map((entry) => entry.kcId) : [],
  );
  const stack = [...base];
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    for (const need of before.get(id) ?? []) {
      if (!base.has(need)) {
        base.add(need);
        stack.push(need);
      }
    }
  }
  if (tested.length === 0) for (const entry of entries) base.add(entry.kcId);
  if (base.size === 0) return null;

  const share =
    input.goalShare ?? (input.goal ? GOAL_SHARE[input.goal] : GOAL_SHARE.pass);
  const count = Math.max(1, Math.ceil((share / 100) * base.size));
  let seen = 0;
  for (const [position, entry] of entries.entries()) {
    if (base.has(entry.kcId) && ++seen === count)
      return { after: position + 1, share, guessed: input.goalShare === null };
  }
  return null;
}
