import { stateOf, type KcState } from "@/features/plan/domain/levels";

export type TaskChoiceInput = {
  /** The KCs the task is for: a chapter's, or a group from earlier days. */
  kcIds: readonly string[];
  /**
   * The Exercises the reader gives, without excluded Materials and Reserved
   * exams, in map order.
   */
  exercises: ReadonlyArray<{ id: string; kcIds: readonly string[] }>;
  /** Exercises already used for a task here. */
  used: ReadonlySet<string>;
  /** Exercises skipped for now, because two solutions disagreed. */
  waiting: ReadonlySet<string>;
  /** KCs a chapter teaches. */
  taught: ReadonlySet<string>;
  states: ReadonlyMap<string, KcState>;
  priorities: ReadonlyMap<string, number>;
};

export type TaskChoice =
  | { kind: "exercise"; exerciseId: string }
  /** A new task by the AI, with the closest real Exercise as its model. */
  | { kind: "new"; modelExerciseId: string | null };

/**
 * A real Exercise that wasn't used here, isn't waiting, tests at least one of
 * the KCs, and whose KCs were all taught or are at least With help. Of those,
 * the one with the most of the KCs wins, then the highest Priority, then map
 * order. Without one, a new task by the AI.
 */
export function chooseTask(input: TaskChoiceInput): TaskChoice {
  const wanted = new Set(input.kcIds);
  const covers = (kcIds: readonly string[]) =>
    kcIds.filter((id) => wanted.has(id)).length;
  const priority = (kcIds: readonly string[]) =>
    Math.max(0, ...kcIds.map((id) => input.priorities.get(id) ?? 0));
  const ready = (id: string) =>
    input.taught.has(id) || stateOf(input.states, id).level !== "new";

  const fitting = input.exercises.filter(
    (exercise) =>
      !input.used.has(exercise.id) &&
      !input.waiting.has(exercise.id) &&
      covers(exercise.kcIds) > 0 &&
      exercise.kcIds.every(ready),
  );
  const best = fitting.toSorted(
    (a, b) =>
      covers(b.kcIds) - covers(a.kcIds) ||
      priority(b.kcIds) - priority(a.kcIds),
  )[0];
  if (best) return { kind: "exercise", exerciseId: best.id };

  const model = input.exercises
    .filter((exercise) => covers(exercise.kcIds) > 0)
    .toSorted((a, b) => covers(b.kcIds) - covers(a.kcIds))[0];
  return { kind: "new", modelExerciseId: model?.id ?? null };
}
