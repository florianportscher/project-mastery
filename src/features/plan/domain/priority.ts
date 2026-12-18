/** What the plan reads of a KC. */
export type PlanKc = {
  id: string;
  name: string;
  /** The Materials whose chunks teach it. */
  materialIds: string[];
  /** The Topics it sits in. */
  topicIds: string[];
};

/** What the plan reads of an Exercise. */
export type PlanExercise = {
  kcIds: string[];
  /** Whether it belongs to an old exam, a Reserved exam included. */
  oldExam: boolean;
  /** The Material it is printed in; null if unknown. */
  materialId: string | null;
};

export type PlanInput = {
  /** In map order. */
  kcs: PlanKc[];
  /** `from` must be learned before `to`. */
  prerequisites: Array<{ from: string; to: string }>;
  exercises: PlanExercise[];
  examScopes: Array<{ topicId: string; scope: "excluded" | "emphasized" }>;
  excludedMaterialIds: string[];
  /** How similar the exam will be to the old ones; null: don't know. */
  similarity: "same" | "similar" | "rough" | null;
  /** The share of the exam the goal needs; null: don't know. */
  goalShare: number | null;
  goal: "pass" | "good_grade" | "master_everything" | null;
  /** KCs the Student has learned (Alone or Kept). */
  learned?: ReadonlySet<string>;
};

type Priority = 1 | 2 | 3;

/** Old-exam Exercises that give a KC Priority 3. */
export const OLD_EXAMS_FOR_3 = 2;
/** Other Exercises that give a KC Priority 2. */
export const OTHERS_FOR_2 = 2;

export type KcPriority = {
  priority: Priority;
  reason: string;
  /** How many old-exam Exercises test it. */
  oldExamTasks: number;
  /** How many other Exercises test it. */
  otherTasks: number;
};

/** The KCs the Brief leaves out: an excluded Topic, or only excluded Materials. */
export function leftOutKcIds(input: PlanInput): Set<string> {
  const excludedTopics = new Set(
    input.examScopes
      .filter(({ scope }) => scope === "excluded")
      .map(({ topicId }) => topicId),
  );
  const excludedMaterials = new Set(input.excludedMaterialIds);
  return new Set(
    input.kcs
      .filter(
        (kc) =>
          kc.topicIds.some((id) => excludedTopics.has(id)) ||
          (kc.materialIds.length > 0 &&
            kc.materialIds.every((id) => excludedMaterials.has(id))),
      )
      .map(({ id }) => id),
  );
}

/** The Exercises Priority counts: none printed in an excluded Material. */
function countedExercises(input: PlanInput): PlanExercise[] {
  const excludedMaterials = new Set(input.excludedMaterialIds);
  return input.exercises.filter(
    (exercise) =>
      exercise.materialId === null ||
      !excludedMaterials.has(exercise.materialId),
  );
}

/**
 * What the Priorities were counted from, for the words the plan puts under
 * each Priority: old-exam tasks (with `same`, those alone), or all
 * Exercises alike when there are no old exams or they are only a rough
 * guide.
 */
export type Counted = "old-exams" | "old-exams-only" | "exercises";

export function countedFrom(input: PlanInput): Counted {
  const hasOldExams = countedExercises(input).some((e) => e.oldExam);
  const similarity = input.similarity ?? "similar";
  if (!hasOldExams || similarity === "rough") return "exercises";
  return similarity === "same" ? "old-exams-only" : "old-exams";
}

const plural = (n: number) => `${n} old exam ${n === 1 ? "task" : "tasks"}`;

/**
 * The Priority of every KC the Brief does not leave out, counted from its
 * Exercises: 3 for two old-exam Exercises or a stressed Topic, 2 for one
 * old-exam Exercise or two others, else 1. "Same" exams no longer let other
 * Exercises lift a KC to 2 (when old exams exist), and "rough" counts old-exam
 * Exercises like all others. A KC a higher one needs gets that Priority.
 */
export function computePriorities(
  input: PlanInput,
  leftOut: ReadonlySet<string>,
): Map<string, KcPriority> {
  const emphasizedTopics = new Set(
    input.examScopes
      .filter(({ scope }) => scope === "emphasized")
      .map(({ topicId }) => topicId),
  );
  const counted = countedExercises(input);
  const hasOldExams = counted.some((exercise) => exercise.oldExam);
  const similarity = input.similarity ?? "similar";

  const own = new Map<string, KcPriority>();
  for (const kc of input.kcs) {
    if (leftOut.has(kc.id)) continue;
    const tested = counted.filter((exercise) => exercise.kcIds.includes(kc.id));
    const oldExamTasks = tested.filter((exercise) => exercise.oldExam).length;
    const otherTasks = tested.length - oldExamTasks;
    const stressed = kc.topicIds.some((id) => emphasizedTopics.has(id));
    const rough = similarity === "rough";
    const oldCount = rough ? 0 : oldExamTasks;
    const otherCount = rough ? tested.length : otherTasks;
    const priority: Priority =
      oldCount >= OLD_EXAMS_FOR_3 || stressed
        ? 3
        : oldCount === 1 ||
            (otherCount >= OTHERS_FOR_2 &&
              !(similarity === "same" && hasOldExams))
          ? 2
          : 1;
    own.set(kc.id, {
      priority,
      reason:
        oldExamTasks === 0 && stressed
          ? "The exam stresses it"
          : oldExamTasks > 0
            ? `In ${plural(oldExamTasks)}`
            : "In no old exam",
      oldExamTasks,
      otherTasks,
    });
  }

  // A KC a higher one needs is raised to it; the Brief's left-out KCs stay out.
  const names = new Map(input.kcs.map((kc) => [kc.id, kc.name]));
  const dependents = new Map<string, string[]>();
  for (const { from, to } of input.prerequisites) {
    if (!own.has(from) || !own.has(to)) continue;
    dependents.set(from, [...(dependents.get(from) ?? []), to]);
  }
  const raised = new Map<string, { priority: Priority; by: string } | null>();
  const effective = (id: string, path: Set<string>): Priority => {
    const base = own.get(id)!.priority;
    if (path.has(id)) return base;
    const known = raised.get(id);
    if (known !== undefined) return known?.priority ?? base;
    const next = new Set(path).add(id);
    let best: { priority: Priority; by: string } | null = null;
    for (const dependent of dependents.get(id) ?? []) {
      const priority = effective(dependent, next);
      if (priority > (best?.priority ?? base))
        best = { priority, by: dependent };
    }
    raised.set(id, best);
    return best?.priority ?? base;
  };

  const result = new Map<string, KcPriority>();
  for (const [id, kc] of own) {
    const priority = effective(id, new Set());
    const by = raised.get(id)?.by;
    result.set(
      id,
      priority > kc.priority && by
        ? { ...kc, priority, reason: `Needed for ${names.get(by)}` }
        : kc,
    );
  }
  return result;
}
