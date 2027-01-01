import type { z } from "zod";
import {
  WEIGHTS,
  weightOf,
  type CourseMap,
  type ExerciseGroup,
  type Part,
  type Question,
  type Weight,
} from "@/features/tutoring/domain/course-map";
import { plain } from "@/features/tutoring/domain/file-parts";
import type { Plan } from "@/features/tutoring/domain/plan";
import type {
  gradeExercisesSchema,
  groupExercisesSchema,
} from "@/features/tutoring/domain/preparation-calls";

/**
 * The exercises of a Course in a few groups, such as its sheets and the quick
 * checks on its slides, and how much each counts. A model suggests both, the
 * Student has the last word, and code does the counting. The tasks of old
 * exams are in no group: they are what the others are measured by.
 */

/**
 * "Problem 2" of "Problem 2 (a)", or nothing when it has no number. In "Now
 * you: one round by hand 1." the number is that of a question, because a
 * title stands before it.
 */
const taskNumber = (label: string) =>
  /^[^\d:?!]*(?::\s*)?[#(]?\d+(?:\.\d+)*/u
    .exec(label)?.[0]
    // Of "Task (1)" the bracket was cut.
    .replace(/\((?=[\d.]+$)/, "")
    .trim() ?? "";

/** The same for all questions of a task: 2a, 2b and 2c are one. */
export const taskOf = ({
  part = "",
  place,
  label,
}: Pick<Question, "place" | "label"> & { part?: string }) =>
  // Two short tasks can stand in one passage.
  [part, place.document, place.from, taskNumber(label)].join("|");

/** How many whole tasks these questions are. */
export const taskCount = (questions: readonly Question[]): number =>
  new Set(questions.map(taskOf)).size;

type Decisions = Pick<Plan, "groupWeights" | "wholeGroups">;

/** A whole task that stands on a sheet or in a lecture. */
export type Exercise = { part: Part; questions: Question[] };

export const exercisesOf = ({
  parts,
  questions,
}: Pick<CourseMap, "parts" | "questions">): Exercise[] =>
  [...Map.groupBy(questions, taskOf).values()].flatMap((own) => {
    const part = parts.find(({ id }) => id === own[0]!.part);
    return part && part.kind !== "exam" ? [{ part, questions: own }] : [];
  });

/** How many exercises one call gets. */
const MOST_IN_CALL = 100;

/**
 * The exercises for each call. Each gets some of everywhere, because the
 * first one finds the groups for the others.
 */
export function exercisePortions(exercises: readonly Exercise[]): Exercise[][] {
  const count = Math.ceil(exercises.length / MOST_IN_CALL);
  return Array.from({ length: count }, (_, portion) =>
    exercises.filter((_, index) => index % count === portion),
  );
}

const MOST_EXAM_QUESTIONS = 60;
const MOST_ASKS_CHARS = 300;

const clipped = (text: string) =>
  text.length > MOST_ASKS_CHARS ? `${text.slice(0, MOST_ASKS_CHARS)} …` : text;

const letterOf = (index: number) => String.fromCharCode(65 + index);

/** One line for each exercise, under the sheet or the lecture it stands in. */
function exerciseLines(exercises: readonly Exercise[]): string[] {
  let before = "";
  return exercises.flatMap(({ part, questions }, index) => {
    const isNew = part.id !== before;
    before = part.id;
    const label = taskNumber(questions[0]!.label) || questions[0]!.label;
    const asks = clipped(questions.map((each) => each.asks).join("; "));
    return [
      ...(isNew
        ? [
            `\n${part.title} (${part.kind === "exercises" ? "exercise sheet" : "lecture"})`,
          ]
        : []),
      `${index + 1}. ${label}: ${asks}`,
    ];
  });
}

/**
 * What the call that finds the groups is sent. The Student reads the names it
 * gives, so it gets nothing of an old exam.
 */
export const groupingText = (
  groups: readonly string[],
  exercises: readonly Exercise[],
): string =>
  [
    "GROUPS SO FAR",
    ...(groups.length > 0
      ? groups.map((name, index) => `${letterOf(index)}. ${name}`)
      : ["none"]),
    "\nEXERCISES",
    ...exerciseLines(exercises),
  ].join("\n");

/** What the call that grades is sent, with some questions of these exams. */
export function gradingText(
  exercises: readonly Exercise[],
  exams: readonly Question[],
): string {
  // Some of every exam, however many there are.
  const step = Math.ceil(exams.length / MOST_EXAM_QUESTIONS);
  const asked = exams
    .filter((_, index) => index % step === 0)
    .map(
      ({ asks, points }) =>
        `- ${clipped(asks)}${points ? ` (${Math.round(points * 10) / 10} points)` : ""}`,
    );
  return [
    "EXERCISES",
    ...exerciseLines(exercises),
    "\nWHAT THE OLD EXAMS ASK",
    ...(asked.length > 0 ? asked : ["There is no old exam to compare with."]),
  ].join("\n");
}

/** The name of the group of one exercise, given by the ids of its questions. */
export type Grouped = { questions: string[]; group: string };
/** What one exercise counts. */
export type Graded = { questions: string[]; weight: Weight };

/** More would be no overview any more. */
const MOST_GROUPS = 8;
/** So many are sent, so that new ones find a letter too. */
const MOST_SENT = 16;

const isNamed = (name: string) => (other: { name: string }) =>
  plain(other.name) === plain(name);

/** The groups that have exercises, and the ones that are empty by now. */
const byUse = ({
  groups = [],
  questions,
}: Pick<CourseMap, "groups" | "questions">) => {
  const isUsed = ({ id }: ExerciseGroup) =>
    questions.some(({ group }) => group === id);
  return {
    used: groups.filter(isUsed),
    empty: groups.filter((group) => !isUsed(group)),
  };
};

/** The names for the next call: of the map, and what was found since. */
export function groupNames(
  map: Pick<CourseMap, "groups" | "questions">,
  grouped: readonly Grouped[],
): string[] {
  const { used, empty } = byUse(map);
  const names = [
    ...used.map(({ name }) => name),
    ...grouped.map(({ group }) => group),
    ...empty.map(({ name }) => name),
  ];
  return [...new Map(names.map((name) => [plain(name), name])).values()].slice(
    0,
    MOST_SENT,
  );
}

const exerciseNumbered = (exercises: readonly Exercise[], number: number) =>
  exercises[number - 1]?.questions.map(({ id }) => id);

/** Only the first answer about an exercise counts. */
const once = <Item extends { exercise: number }>(items: readonly Item[]) =>
  items.filter(
    ({ exercise }, index) =>
      items.findIndex((other) => other.exercise === exercise) === index,
  );

/** The groups in an answer. What it forgot or gave no name is left out. */
export function groupsOf(
  { groups: added, sorted }: z.infer<typeof groupExercisesSchema>,
  groups: readonly string[],
  exercises: readonly Exercise[],
): Grouped[] {
  const letter = (text: string) => text.trim().charAt(0).toUpperCase();
  const names = new Map(groups.map((name, index) => [letterOf(index), name]));
  for (const { group, name } of added) {
    // One that is there already keeps its name.
    if (!names.has(letter(group)) && name.trim()) {
      names.set(letter(group), name.trim());
    }
  }
  return once(sorted).flatMap(({ exercise, group }) => {
    const questions = exerciseNumbered(exercises, exercise);
    const name = names.get(letter(group));
    return questions && name ? [{ questions, group: name }] : [];
  });
}

/** What the exercises in an answer count. */
export const gradesOf = (
  { graded }: z.infer<typeof gradeExercisesSchema>,
  exercises: readonly Exercise[],
): Graded[] =>
  once(graded).flatMap(({ exercise, counts }) => {
    const questions = exerciseNumbered(exercises, exercise);
    return questions ? [{ questions, weight: counts }] : [];
  });

/** The weight that most of these have; of two, the one that counts more. */
const mostCommon = (weights: readonly Weight[]): Weight =>
  WEIGHTS.toSorted(
    (a, b) =>
      weights.filter((each) => each === b).length -
      weights.filter((each) => each === a).length,
  )[0]!;

/**
 * All groups, and the ones that may hold exercises now: those in use, and of
 * the others, new or empty by now, the largest until it is enough.
 */
function withNewGroups(map: CourseMap, grouped: readonly Grouped[]) {
  const known = map.groups ?? [];
  const { used } = byUse(map);
  const last = Math.max(0, ...known.map(({ id }) => Number(id.slice(1))));
  const joined = [
    ...Map.groupBy(
      grouped.filter(({ group }) => !used.some(isNamed(group))),
      ({ group }) => plain(group),
    ).values(),
  ]
    .toSorted((a, b) => b.length - a.length)
    .slice(0, Math.max(0, MOST_GROUPS - used.length))
    .map(
      ([first], index): ExerciseGroup =>
        known.find(isNamed(first!.group)) ?? {
          id: `G${last + 1 + index}`,
          name: first!.group,
        },
    );
  return {
    groups: [...known, ...joined.filter((group) => !known.includes(group))],
    open: [...used, ...joined],
  };
}

/**
 * The map with these groups and grades. An exercise that has a group keeps
 * it, and a group its id and its name, because the Student's decision hangs
 * on them. One whose group was too many joins the nearest exercise that has
 * one. Each exercise remembers what it counts itself, so that later ones in
 * its group change nothing about it.
 */
export function withGroups(
  map: CourseMap,
  grouped: readonly Grouped[],
  graded: readonly Graded[],
): CourseMap {
  const { groups, open } = withNewGroups(map, grouped);
  if (groups.length === 0 && graded.length === 0) return map;
  const wanted = new Map(
    grouped.flatMap(({ questions, group }) =>
      questions.map((id) => [id, group]),
    ),
  );
  const weights = new Map(
    graded.flatMap(({ questions, weight }) =>
      questions.map((id) => [id, weight]),
    ),
  );
  const all = exercisesOf(map);
  const placed = all.map(({ questions: [first] }) => {
    const name = wanted.get(first!.id);
    return (
      first!.group ??
      (name === undefined ? undefined : open.find(isNamed(name))?.id)
    );
  });
  const nearest = (index: number) =>
    all
      .map(({ part }, other) => ({
        group: placed[other],
        // Any in the same sheet or lecture is nearer than one elsewhere.
        far:
          Math.abs(other - index) +
          (part === all[index]!.part ? 0 : all.length),
      }))
      .filter(({ group }) => group !== undefined)
      .toSorted((a, b) => a.far - b.far)[0]?.group;
  const groupOf = new Map(
    all.flatMap(({ questions }, index) => {
      const group =
        placed[index] ??
        (wanted.has(questions[0]!.id) ? nearest(index) : undefined);
      return questions.map(({ id }) => [id, group]);
    }),
  );
  const questions = map.questions.map((question) => {
    const group = groupOf.get(question.id);
    const weight = weights.get(question.id) ?? question.weight;
    return { ...question, ...(group && { group }), ...(weight && { weight }) };
  });
  return {
    ...map,
    questions,
    groups: groups.map((group) => {
      const own = exercisesOf({ ...map, questions }).flatMap(
        ({ questions: [first] }) =>
          first!.group === group.id && first!.weight ? [first!.weight] : [],
      );
      return own.length > 0 ? { ...group, weight: mostCommon(own) } : group;
    }),
  };
}

/** Whether there is nothing to solve in any exercise of a group. */
export const isWithoutTasks = (map: CourseMap, group: string): boolean =>
  map.questions
    .filter((question) => question.group === group)
    .every((question) => weightOf(map, question) === "none");

/**
 * The map with what the Student decided about the groups. A decision is about
 * every exercise of the group, also when it is what was suggested. Only one
 * in which there is nothing to solve doesn't become a task by it, unless the
 * whole group was like that when the Student decided (`wholeGroups`).
 */
export function withDecisions(
  map: CourseMap,
  { groupWeights, wholeGroups }: Decisions,
): CourseMap {
  if (Object.keys(groupWeights).length === 0) return map;
  return {
    ...map,
    questions: map.questions.map((question) => {
      const { group = "" } = question;
      const weight = groupWeights[group];
      return weight &&
        (wholeGroups.includes(group) || weightOf(map, question) !== "none")
        ? { ...question, weight }
        : question;
    }),
  };
}

/** A group with its size, for the briefing and the plan. */
export type GroupView = ExerciseGroup & {
  exercises: Exercise[];
  /** How many of them count otherwise than the group. */
  others: Array<{ weight: Weight; count: number }>;
};

/** The groups that have exercises, with what counts in this map. */
export function groupViews(
  map: Pick<CourseMap, "parts" | "questions" | "groups">,
  groupWeights: Plan["groupWeights"] = {},
): GroupView[] {
  const all = exercisesOf(map);
  return (map.groups ?? []).flatMap((group) => {
    const exercises = all.filter(
      ({ questions }) => questions[0]!.group === group.id,
    );
    const weight = groupWeights[group.id] ?? group.weight;
    const count = (other: Weight) =>
      exercises.filter(
        ({ questions }) => weightOf(map, questions[0]!) === other,
      ).length;
    return exercises.length > 0
      ? [
          {
            ...group,
            weight,
            exercises,
            others: WEIGHTS.filter((other) => weight && other !== weight)
              .map((other) => ({ weight: other, count: count(other) }))
              .filter((other) => other.count > 0),
          },
        ]
      : [];
  });
}

/** The groups about which the Student decided something of their own. */
export const decidedGroups = (
  map: CourseMap,
  plan: Decisions | null,
): GroupView[] =>
  plan
    ? groupViews(withDecisions(map, plan), plan.groupWeights).filter(
        ({ id }) => plan.groupWeights[id],
      )
    : [];

const COUNTS: Record<Weight, string> = {
  full: "fully",
  little: "a little",
  none: "not at all",
};

/** Such as "a little, but 2 of them fully and 3 not at all". */
export function groupText({ weight, others, exercises }: GroupView): string {
  if (!weight) return "fully for now, not measured yet";
  const [first] = others;
  if (first?.count === exercises.length) return COUNTS[first.weight];
  return `${COUNTS[weight]}${
    first
      ? `, but ${others.map((other, index) => `${other.count}${index === 0 ? " of them" : ""} ${COUNTS[other.weight]}`).join(" and ")}`
      : ""
  }`;
}
