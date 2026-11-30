/**
 * The Priority of each KC of a Course for the Student's exam, computed when
 * read from old exams, Exercises and what the Brief excludes or stresses:
 *
 *   Priority = scope × (0.25 + 0.5 × oldExamShare + 0.25 × exerciseShare)
 *
 * Then a KC is at least as important as any KC that builds on it, directly
 * or not, unless its own scope factor is 0.
 *
 * Pure code; `server/priorities.ts` feeds it the stored map and Brief.
 */

type PriorityKc = {
  id: string;
  name: string;
  /**
   * The Topic that holds it, then that Topic's ancestors up to the top;
   * empty when no Topic holds it.
   */
  topics: string[];
  sources: string[];
};

/** A Student-confirmed statement about one Topic and its subtree. */
type ExamScope = {
  topicId: string;
  scope: "excluded" | "emphasized";
  words: string;
};

export type PriorityInput = {
  kcs: PriorityKc[];
  /** `from` is a Prerequisite of `to`. */
  prerequisites: Array<{ from: string; to: string }>;
  /** `oldExam`: in an exam the Student confirmed as an old exam. */
  exercises: Array<{ kcs: string[]; oldExam?: boolean }>;
  chunkMaterials: Record<string, string>;
  materials: Record<string, { name: string }>;
  excludedMaterialIds: string[];
  examScopes: ExamScope[];
};

type PriorityLevel = "high" | "medium" | "low" | "excluded";

export type KcPriority = {
  value: number;
  level: PriorityLevel;
  reasons: string[];
};

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

function exerciseCounts(input: PriorityInput) {
  const counts = new Map(
    input.kcs.map((kc) => [kc.id, { exercises: 0, oldExam: 0 }]),
  );
  for (const exercise of input.exercises) {
    const oldExam = exercise.oldExam === true;
    for (const id of new Set(exercise.kcs)) {
      const count = counts.get(id);
      if (!count) continue;
      count.exercises += 1;
      if (oldExam) count.oldExam += 1;
    }
  }
  return counts;
}

/**
 * A KC's scope factor and its reason: 0 when all its sources are in
 * excluded Materials, else its Topic's exam scope, else the nearest one up
 * its Topic's ancestors.
 */
function scopeOf(
  kc: PriorityKc,
  input: PriorityInput,
  excluded: ReadonlySet<string>,
): { factor: number; reason: string | null } {
  const materials = kc.sources.map((id) => input.chunkMaterials[id] ?? "");
  if (materials.length > 0 && materials.every((id) => excluded.has(id))) {
    const names = [...new Set(materials)]
      .map((id) => input.materials[id]?.name ?? "a Material")
      .toSorted();
    return { factor: 0, reason: `Excluded: you skip ${names.join(", ")}` };
  }
  const scope = kc.topics
    .map((topicId) => input.examScopes.find((s) => s.topicId === topicId))
    .find((found) => found !== undefined);
  if (!scope) return { factor: 1, reason: null };
  return scope.scope === "excluded"
    ? { factor: 0, reason: `Excluded in the Brief: ${scope.words}` }
    : { factor: 2, reason: `Emphasized in the Brief: ${scope.words}` };
}

/**
 * The map page's level of a Priority: "excluded" at 0, else "high",
 * "medium" or "low" by tertiles of the Course's other priorities above 0
 * (`ranked`). Equal priorities get the same level: the level follows how
 * many rank strictly above it.
 */
function levelOf(priority: number, ranked: number[]): PriorityLevel {
  if (priority <= 0) return "excluded";
  const share =
    ranked.filter((other) => other > priority).length / ranked.length;
  return share < 1 / 3 ? "high" : share < 2 / 3 ? "medium" : "low";
}

/** Each KC's Priority, by KC id. */
export function kcPriorities(input: PriorityInput): Record<string, KcPriority> {
  const counts = exerciseCounts(input);
  const maxOldExam = Math.max(0, ...[...counts.values()].map((c) => c.oldExam));
  const maxExercises = Math.max(
    0,
    ...[...counts.values()].map((c) => c.exercises),
  );
  const excluded = new Set(input.excludedMaterialIds);
  type Own = { priority: number; excluded: boolean; reasons: string[] };
  const own = new Map<string, Own>(
    input.kcs.map((kc) => {
      const count = counts.get(kc.id) ?? { exercises: 0, oldExam: 0 };
      const scope = scopeOf(kc, input, excluded);
      const oldExamShare = maxOldExam > 0 ? count.oldExam / maxOldExam : 0;
      const exerciseShare =
        maxExercises > 0 ? count.exercises / maxExercises : 0;
      const reasons =
        scope.factor === 0
          ? [scope.reason as string]
          : [
              count.oldExam > 0 &&
                `Tested in ${plural(count.oldExam, "old-exam Exercise", "old-exam Exercises")}`,
              count.exercises > 0 &&
                `Tested in ${plural(count.exercises, "Exercise", "Exercises")}`,
              scope.reason,
            ].filter((reason) => typeof reason === "string");
      return [
        kc.id,
        {
          priority:
            scope.factor * (0.25 + 0.5 * oldExamShare + 0.25 * exerciseShare),
          excluded: scope.factor === 0,
          reasons,
        },
      ];
    }),
  );
  const kcById = new Map(input.kcs.map((kc) => [kc.id, kc]));
  const dependents = new Map<string, PriorityKc[]>();
  for (const { from, to } of input.prerequisites) {
    const kc = kcById.get(to);
    if (kc) dependents.set(from, [...(dependents.get(from) ?? []), kc]);
  }
  // The highest own Priority of a KC and everything that builds on it,
  // directly or not, and the dependent it comes through.
  type Reach = { priority: number; from: PriorityKc | null };
  const reached = new Map<string, Reach>();
  const reach = (kc: PriorityKc, visiting: Set<string>): number => {
    const known = reached.get(kc.id);
    if (known) return known.priority;
    let best: Reach = { priority: 0, from: null };
    visiting.add(kc.id);
    for (const dependent of dependents.get(kc.id) ?? []) {
      if (visiting.has(dependent.id)) continue;
      const priority = reach(dependent, visiting);
      if (priority > best.priority) best = { priority, from: dependent };
    }
    visiting.delete(kc.id);
    const mine = (own.get(kc.id) as Own).priority;
    reached.set(
      kc.id,
      mine >= best.priority ? { priority: mine, from: null } : best,
    );
    return Math.max(mine, best.priority);
  };
  const resolved = input.kcs.map((kc) => {
    reach(kc, new Set());
    const mine = own.get(kc.id) as Own;
    const { priority, from } = reached.get(kc.id) as Reach;
    // An excluded KC stays at 0: the Student confirmed it.
    return [
      kc.id,
      !mine.excluded && from
        ? { priority, reasons: [...mine.reasons, `Needed for ${from.name}`] }
        : mine,
    ] as const;
  });
  const ranked = resolved
    .map(([, { priority }]) => priority)
    .filter((priority) => priority > 0);
  return Object.fromEntries(
    resolved.map(([id, { priority, reasons }]) => [
      id,
      { value: priority, level: levelOf(priority, ranked), reasons },
    ]),
  );
}
