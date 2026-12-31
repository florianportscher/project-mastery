import {
  oldExams,
  solvedParts,
  type CourseMap,
  type Part,
  type Question,
} from "@/features/tutoring/domain/course-map";
import type { Plan } from "@/features/tutoring/domain/plan";

/**
 * Which old exams and exercise sheets count, as the Student said, and how
 * often they ask about something.
 */

/** The parts with exercises that the Student can call not relevant. */
export const exerciseSheets = ({ parts }: Pick<CourseMap, "parts">): Part[] =>
  parts.filter(({ kind, gone }) => kind === "exercises" && !gone);

/**
 * These exams and sheets, with the exams that are one of them once more. A
 * new version of a sheet may teach by now, and then it is none.
 */
export const withTwins = (
  { parts }: Pick<CourseMap, "parts">,
  ids: readonly string[],
): Part[] =>
  parts.filter(
    ({ id, kind, repeats }) =>
      (kind === "exam" || kind === "exercises") &&
      (ids.includes(id) || (repeats !== null && ids.includes(repeats))),
  );

/**
 * The exams and sheets that don't count, with an exam that is one of them once
 * more and the solutions that belong to nothing else.
 */
export function setAsideParts(
  map: Pick<CourseMap, "parts" | "questions">,
  { notRelevant }: Pick<Plan, "notRelevant">,
): Part[] {
  const named = withTwins(map, notRelevant).map(({ id }) => id);
  return map.parts.filter((part) => {
    if (part.kind !== "solutions") return named.includes(part.id);
    const solved = solvedParts(map, part);
    return solved.length > 0 && solved.every((id) => named.includes(id));
  });
}

/**
 * The map without the exams and sheets that don't count. Only for what is
 * counted and practised: what is closed has to be read from the whole map.
 */
export function relevantMap(
  map: CourseMap,
  plan: Pick<Plan, "notRelevant"> | null,
): CourseMap {
  if (!plan || plan.notRelevant.length === 0) return map;
  const aside = new Set(setAsideParts(map, plan).map(({ id }) => id));
  return {
    ...map,
    parts: map.parts.filter(({ id }) => !aside.has(id)),
    questions: map.questions.filter(({ part }) => !aside.has(part)),
  };
}

/** "Problem 2" of "Problem 2 (a)", or nothing when it has no number. */
const taskNumber = (label: string) =>
  /^\D*\d+(?:\.\d+)*/.exec(label)?.[0].trim() ?? "";

/** How many whole tasks these questions are: 2a, 2b and 2c are one. */
export const taskCount = (questions: readonly Question[]): number =>
  new Set(
    questions.map(({ part, place, label }) =>
      // Two short tasks can stand in one passage.
      [part, place.document, place.from, taskNumber(label)].join("|"),
    ),
  ).size;

export type Asked = {
  /** How many of the old exams ask about it. */
  exams: number;
  ofExams: number;
  /** How many exercises do, on sheets and in lectures. */
  exercises: number;
};

/** How often the questions picked by `is` are asked. */
export function askedIn(
  map: Pick<CourseMap, "parts" | "questions">,
  is: (question: Question) => boolean,
): Asked {
  const exams = oldExams(map).filter(({ questions }) => questions.length > 0);
  const isExam = new Set(
    map.parts.filter(({ kind }) => kind === "exam").map(({ id }) => id),
  );
  return {
    exams: exams.filter(({ questions }) => questions.some(is)).length,
    ofExams: exams.length,
    exercises: taskCount(
      map.questions.filter(
        (question) => is(question) && !isExam.has(question.part),
      ),
    ),
  };
}
