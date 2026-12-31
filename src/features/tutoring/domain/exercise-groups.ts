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
import type { gradeExercisesSchema } from "@/features/tutoring/domain/preparation-calls";

/**
 * The exercises of a Course in a few groups, such as its sheets and the quick
 * checks on its slides, and how much each counts. A model suggests both, the
 * Student has the last word, and code does the counting. The tasks of old
 * exams are in no group: they are what the others are measured by.
 */

/**
 * "Problem 2" of "Problem 2 (a)", or nothing when it has no number. In "Now
 * you: one round by hand 1." the number is that of a question.
 */
const taskNumber = (label: string) =>
  /^[^\p{L}\d]*(?:[\p{L}.-]+\s+){0,2}\p{L}*\d+(?:\.\d+)*/u
    .exec(label)?.[0]
    .trim() ?? "";

/** The same for all questions of a task: 2a, 2b and 2c are one. */
const taskOf = ({ part, place, label }: Question) =>
  // Two short tasks can stand in one passage.
  [part, place.document, place.from, taskNumber(label)].join("|");

/** How many whole tasks these questions are. */
export const taskCount = (questions: readonly Question[]): number =>
  new Set(questions.map(taskOf)).size;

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

/** How many exercises one call grades. */
const MOST_IN_CALL = 100;

/**
 * The exercises for each call. Each gets some of everywhere, because the
 * first one also finds the groups for the others.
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

/**
 * What the call that grades is sent: the names of the groups so far, one line
 * for each exercise, and some questions of these old exams.
 */
export function gradeText(
  groups: readonly string[],
  exercises: readonly Exercise[],
  exams: readonly Question[],
): string {
  let before = "";
  const lines = exercises.flatMap(({ part, questions }, index) => {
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
  // Some of every exam, however many there are.
  const step = Math.ceil(exams.length / MOST_EXAM_QUESTIONS);
  const asked = exams
    .filter((_, index) => index % step === 0)
    .map(
      ({ asks, points }) =>
        `- ${clipped(asks)}${points ? ` (${Math.round(points * 10) / 10} points)` : ""}`,
    );
  return [
    "GROUPS SO FAR",
    ...(groups.length > 0
      ? groups.map((name, index) => `${letterOf(index)}. ${name}`)
      : ["none"]),
    "\nEXERCISES",
    ...lines,
    "\nWHAT THE OLD EXAMS ASK",
    ...(asked.length > 0 ? asked : ["There is no old exam."]),
  ].join("\n");
}

/** What was said about one exercise. */
export type Grade = {
  /** The ids of its questions. */
  questions: string[];
  /** The name of its group. */
  group: string;
  weight: Weight;
};

/** More would be no overview any more. */
const MOST_GROUPS = 8;

/** The names of the groups so far, with those that these grades add. */
export const groupNames = (
  groups: readonly string[],
  grades: readonly Grade[],
): string[] =>
  grades.reduce<string[]>(
    (names, { group }) =>
      names.some((name) => plain(name) === plain(group))
        ? names
        : [...names, group],
    [...groups],
  );

/**
 * The answer about these exercises. One that it forgot, or put in a group
 * that isn't there, is left out.
 */
export function gradesOf(
  { groups: added, graded }: z.infer<typeof gradeExercisesSchema>,
  groups: readonly string[],
  exercises: readonly Exercise[],
): Grade[] {
  const letter = (text: string) => text.trim().charAt(0).toUpperCase();
  const names = new Map(groups.map((name, index) => [letterOf(index), name]));
  for (const { group, name } of added) {
    if (names.size < MOST_GROUPS && !names.has(letter(group)) && name.trim()) {
      names.set(letter(group), name.trim());
    }
  }
  return exercises.flatMap(({ questions }, index) => {
    const answer = graded.find(({ exercise }) => exercise === index + 1);
    const group = answer && names.get(letter(answer.group));
    return group
      ? [
          {
            questions: questions.map(({ id }) => id),
            group,
            weight: answer.counts,
          },
        ]
      : [];
  });
}

/** The weight that most of these have; of two, the one that counts more. */
const mostCommon = (weights: readonly Weight[]): Weight =>
  WEIGHTS.toSorted(
    (a, b) =>
      weights.filter((each) => each === b).length -
      weights.filter((each) => each === a).length,
  )[0]!;

/**
 * The map with these grades. A group keeps its id and its name, because the
 * Student's decision hangs on it, and also its weight as long as one of its
 * exercises was not graded again. An exercise remembers its own weight only
 * where that is another one than its group's.
 */
export function withGrades(
  map: CourseMap,
  grades: readonly Grade[],
  calls: string[],
): CourseMap {
  if (grades.length === 0) return map;
  const before = map.groups ?? [];
  const last = Math.max(0, ...before.map(({ id }) => Number(id.slice(1))));
  const names = groupNames(
    before.map(({ name }) => name),
    grades,
  );
  const gradeOf = new Map(
    grades.flatMap((grade) => grade.questions.map((id) => [id, grade])),
  );
  const groups = names.map((name, index): ExerciseGroup => {
    const known = before[index];
    const own = grades.filter(({ group }) => plain(group) === plain(name));
    const isKept =
      known &&
      (own.length === 0 ||
        map.questions.some(
          ({ id, group }) => group === known.id && !gradeOf.has(id),
        ));
    return isKept
      ? known
      : {
          id: known?.id ?? `G${last + 1 + index - before.length}`,
          name,
          weight: mostCommon(own.map(({ weight }) => weight)),
        };
  });
  return {
    ...map,
    groups,
    questions: map.questions.map((question) => {
      const grade = gradeOf.get(question.id);
      if (!grade) return question;
      const group = groups.find(
        ({ name }) => plain(name) === plain(grade.group),
      )!;
      return {
        ...question,
        group: group.id,
        weight: grade.weight === group.weight ? undefined : grade.weight,
      };
    }),
    calls: { ...map.calls, grade_exercises: calls },
  };
}

/**
 * The map with what the Student decided about the groups. A decision is about
 * all exercises of the group, but one in which there is nothing to solve
 * doesn't become a task by it, unless the whole group is like that and the
 * Student wants it all the same.
 */
export function withDecisions(
  map: CourseMap,
  { groupWeights }: Pick<Plan, "groupWeights">,
): CourseMap {
  const decided = (map.groups ?? []).filter(
    ({ id, weight }) => (groupWeights[id] ?? weight) !== weight,
  );
  if (decided.length === 0) return map;
  return {
    ...map,
    questions: map.questions.map((question) =>
      question.weight !== "none" &&
      decided.some(({ id }) => id === question.group)
        ? { ...question, weight: groupWeights[question.group!] }
        : question,
    ),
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
            others: WEIGHTS.filter((other) => other !== weight)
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
  plan: Pick<Plan, "groupWeights"> | null,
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
export const groupText = ({ weight, others }: GroupView): string =>
  `${COUNTS[weight]}${
    others.length > 0
      ? `, but ${others.map((other, index) => `${other.count}${index === 0 ? " of them" : ""} ${COUNTS[other.weight]}`).join(" and ")}`
      : ""
  }`;
