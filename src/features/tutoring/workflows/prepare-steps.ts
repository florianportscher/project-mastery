import "server-only";
import {
  isInPlace,
  type CourseMap,
  type Part,
  type Place,
  type Question,
  type SourceDocument,
} from "@/features/tutoring/domain/course-map";
import {
  joinedTasks,
  listedTasks,
  MOST_TASK_CHARS,
  numberedText,
  partsOf,
  passagesIn,
  portionsOf,
  questionsOf,
  skeleton,
  topicsOf,
  UnusableAnswer,
  type FilePart,
  type FoundPart,
} from "@/features/tutoring/domain/file-parts";
import {
  allQuestions,
  joinedCourse,
  joinText,
  placedQuestions,
  questionLines,
  solvedQuestions,
  topicsText,
  type Placed,
  type Solved,
} from "@/features/tutoring/domain/joined-course";
import {
  lastNumbers,
  withGoneExams,
  missingParts,
} from "@/features/tutoring/domain/known-course";
import {
  gradesOf,
  gradingText,
  groupingText,
  groupsOf,
  type Exercise,
  type Graded,
  type Grouped,
} from "@/features/tutoring/domain/exercise-groups";
import type { Passage } from "@/features/tutoring/domain/passages";
import {
  cutTopicsSchema,
  foundPartsSchema,
  gradeExercisesSchema,
  groupExercisesSchema,
  joinPartsSchema,
  listTasksSchema,
  matchSolutionsSchema,
  partHead,
  placeQuestionsSchema,
} from "@/features/tutoring/domain/preparation-calls";
import { changeText } from "@/features/tutoring/ai/preparation";
import { readCourseFiles } from "@/features/tutoring/server/course-files";
import { RATE_LIMITED_STEP_RETRIES } from "@/features/usage/server";
import {
  ask,
  askAll,
  type Answer,
  type Course,
} from "@/features/tutoring/workflows/ask-preparation";
import {
  loadDocument,
  openCourse,
  type Preparation,
} from "@/features/tutoring/workflows/preparation-loading";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AdminSupabase } from "@/lib/supabase/types";

/** The steps of a preparation that ask the model. */

/** A part that was found, and what has to be asked about it. */
export type PartToRead = FoundPart & {
  call: string;
  /** Passages of its topics call, or of each if it is too long for one. */
  portions: Array<{ from: number; to: number }>;
  hasTasks: boolean;
};

const isExercise = ({ label }: Passage) => label === "exercise";

/** The lectures, sheets and exams in one Material (task `find_parts`). */
export async function findParts(
  run: Preparation,
  document: SourceDocument,
): Promise<Answer<PartToRead[]>> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return { kind: "gone" };
  const passages = await loadDocument(admin, course, document);
  // A file in which nothing could be read has no part.
  if (passages.length === 0) return { kind: "value", value: [] };
  return ask(
    admin,
    course,
    "find_parts",
    `${partHead(document.name)}\n\n${skeleton(passages)}`,
    (output, call) =>
      partsOf(foundPartsSchema.parse(output), passages).map((part) => {
        const own = passagesIn(passages, part.place);
        const isTaught = part.kind === "teaching" || part.kind === "other";
        return {
          ...part,
          call,
          portions: isTaught
            ? portionsOf(own).map((portion) => ({
                from: portion[0]!.number,
                to: portion.at(-1)!.number,
              }))
            : [],
          hasTasks:
            part.kind === "exam" ||
            part.kind === "exercises" ||
            (isTaught && own.some(isExercise)),
        };
      }),
  );
}
findParts.maxRetries = RATE_LIMITED_STEP_RETRIES;

/**
 * The topics of a lecture or a portion of it (task `cut_topics`). With a
 * `change`, they are the topics so far with what the Student wants changed.
 */
export async function cutTopics(
  run: Preparation,
  document: SourceDocument,
  part: PartToRead,
  portion: { from: number; to: number },
  change?: { topics: FilePart["topics"]; wish: string },
): Promise<
  Answer<
    Pick<FilePart, "topics" | "aside" | "printed" | "plan"> & { call: string }
  >
> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return { kind: "gone" };
  const passages = passagesIn(
    await loadDocument(admin, course, document),
    portion,
  );
  return ask(
    admin,
    course,
    "cut_topics",
    [
      partHead(document.name, part.title),
      numberedText(passages),
      ...(change ? [changeText(change, portion)] : []),
    ].join("\n\n"),
    (output, call) => ({
      ...topicsOf(cutTopicsSchema.parse(output), passages),
      call,
    }),
  );
}
cutTopics.maxRetries = RATE_LIMITED_STEP_RETRIES;

/**
 * The questions of a sheet, an exam or a lecture (task `list_tasks`). An
 * answer without any, or with one that stands nowhere, is no use, unless
 * this `isLast`: some exams are only pictures, and the Course goes on.
 */
export async function listTasks(
  run: Preparation,
  document: SourceDocument,
  part: PartToRead,
  isLast: boolean,
): Promise<Answer<Pick<FilePart, "questions"> & { calls: string[] }>> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return { kind: "gone" };
  const passages = passagesIn(
    await loadDocument(admin, course, document),
    part.place,
  );
  // Of a lecture its exercises are enough, and nobody here needs a solution.
  const isTaught = part.portions.length > 0;
  const sent = passages.filter((passage) =>
    isTaught ? isExercise(passage) : passage.label !== "solution",
  );
  const listed = await askAll(portionsOf(sent, MOST_TASK_CHARS), (portion) =>
    ask(
      admin,
      course,
      "list_tasks",
      `${partHead(document.name, part.title)}\n\n${numberedText(portion)}`,
      (output, call, isStored) => ({
        tasks: listedTasks(listTasksSchema.parse(output), portion, {
          hasTasks: !isTaught,
          // One that is stored was good enough before.
          mayMiss: isLast || isStored,
        }),
        call,
      }),
    ),
  );
  if (listed.kind !== "value") return listed;
  const tasks = joinedTasks(listed.value.map((each) => each.tasks));
  return {
    kind: "value",
    value: {
      questions: questionsOf(tasks, passages),
      calls: listed.value.map(({ call }) => call),
    },
  };
}
listTasks.maxRetries = RATE_LIMITED_STEP_RETRIES;

/**
 * One Course of the parts of all Materials (task `join_parts`), which keeps
 * the ids that it had before. A single lecture without a printed plan needs
 * no call.
 */
export async function joinParts(
  run: Preparation,
  documents: SourceDocument[],
  files: FilePart[],
): Promise<Answer<CourseMap>> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run, "Putting the lectures in order");
  if (!course) return { kind: "gone" };
  const { map } = await readCourseFiles(admin, course.id);
  const missing = map ? missingParts(map, files) : [];
  const known = {
    before: map && { last: lastNumbers(map), groups: map.groups },
    missing,
    now: new Date().toISOString(),
  };
  const text = joinText(files, missing);
  if (text === null) {
    const alone = { order: [], same: [], announced: [], needs: [] };
    return {
      kind: "value",
      value: joinedCourse(documents, files, alone, { ...known, calls: [] }),
    };
  }
  return ask(admin, course, "join_parts", text, (output, call) =>
    joinedCourse(documents, files, joinPartsSchema.parse(output), {
      ...known,
      calls: [call],
    }),
  );
}
joinParts.maxRetries = RATE_LIMITED_STEP_RETRIES;

/** The passages of a part, and its Material's name. */
async function loadPart(
  admin: AdminSupabase,
  course: Course,
  { documents }: CourseMap,
  part: Part,
) {
  const document = documents.find(({ id }) => id === part.place.document)!;
  const passages = await loadDocument(admin, course, document);
  return { document, passages: passagesIn(passages, part.place) };
}

/**
 * The topics that these questions of an exam, a sheet or a lecture test (task
 * `place_questions`). With `mustHaveAll`, an answer that forgot one is no use.
 */
export async function placeQuestions(
  run: Preparation,
  map: CourseMap,
  part: Part,
  questions: string[],
  mustHaveAll: boolean,
): Promise<Answer<{ calls: string[]; questions: Placed }>> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(
    admin,
    run,
    "Finding what the exams and exercises ask",
  );
  if (!course) return { kind: "gone" };
  const { document, passages } = await loadPart(admin, course, map, part);
  const wanted = map.questions.filter(({ id }) => questions.includes(id));
  // An exam tells one story, but of a lecture its other pages say nothing.
  const isTaught = part.kind === "teaching" || part.kind === "other";
  const sent = passages.filter(
    (passage) =>
      passage.label !== "solution" &&
      (!isTaught || wanted.some(({ place }) => isInPlace(place, passage))),
  );
  // A task may go on in the next portion; its questions are asked once.
  const isFirstWith = (place: Place, index: number, all: Passage[][]) =>
    Math.max(
      0,
      all.findIndex((portion) =>
        portion.some((passage) => isInPlace(place, passage)),
      ),
    ) === index;
  const portions = portionsOf(sent, MOST_TASK_CHARS)
    .map((portion, index, all) => ({
      portion,
      questions: wanted.filter(({ place }) => isFirstWith(place, index, all)),
    }))
    .filter((each) => each.questions.length > 0);
  const placed = await askAll(portions, ({ portion, questions: own }) =>
    ask(
      admin,
      course,
      "place_questions",
      `${topicsText(map)}\n\nEXAM, SHEET OR SELF-TEST\n${partHead(document.name, part.title)}\n\n${numberedText(portion)}\n\nQUESTIONS\n${questionLines(own)}`,
      (output, call) => {
        const found = placedQuestions(
          placeQuestionsSchema.parse(output),
          map,
          own,
        );
        if (mustHaveAll && found.length < own.length) {
          throw new UnusableAnswer("Questions are missing.");
        }
        return { found, call };
      },
    ),
  );
  if (placed.kind !== "value") return placed;
  return {
    kind: "value",
    value: {
      questions: placed.value.flatMap(({ found }) => found),
      calls: placed.value.map(({ call }) => call),
    },
  };
}
placeQuestions.maxRetries = RATE_LIMITED_STEP_RETRIES;

/** The group of each of these exercises (task `group_exercises`). */
export async function groupExercises(
  run: Preparation,
  exercises: Exercise[],
  /** The names of the groups so far. */
  groups: string[],
): Promise<Answer<{ found: Grouped[]; call: string }>> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return { kind: "gone" };
  return ask(
    admin,
    course,
    "group_exercises",
    groupingText(groups, exercises),
    (output, call) => {
      const answer = groupExercisesSchema.parse(output);
      const found = groupsOf(answer, groups, exercises);
      if (found.length === 0) throw new UnusableAnswer("It sorts nothing.");
      return { found, call };
    },
  );
}
groupExercises.maxRetries = RATE_LIMITED_STEP_RETRIES;

/**
 * What these exercises are worth (task `grade_exercises`), measured by these
 * questions of old exams.
 */
export async function gradeExercises(
  run: Preparation,
  exercises: Exercise[],
  exams: Question[],
): Promise<Answer<{ found: Graded[]; call: string }>> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return { kind: "gone" };
  return ask(
    admin,
    course,
    "grade_exercises",
    gradingText(exercises, exams),
    (output, call) => {
      const found = gradesOf(gradeExercisesSchema.parse(output), exercises);
      if (found.length === 0) throw new UnusableAnswer("It grades nothing.");
      return { found, call };
    },
  );
}
gradeExercises.maxRetries = RATE_LIMITED_STEP_RETRIES;

/** The questions that printed solutions answer (task `match_solutions`). */
export async function matchSolutions(
  run: Preparation,
  map: CourseMap,
  part: Part,
): Promise<Answer<{ part: string; calls: string[]; solutions: Solved }>> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return { kind: "gone" };
  const [{ document, passages }, stored] = await Promise.all([
    loadPart(admin, course, map, part),
    readCourseFiles(admin, course.id),
  ]);
  const asked = withGoneExams(map, stored.map, stored.plan?.keptParts ?? []);
  if (asked.questions.length === 0) {
    return {
      kind: "value",
      value: { part: part.id, calls: [], solutions: [] },
    };
  }
  const solved = await askAll(
    portionsOf(passages, MOST_TASK_CHARS),
    (portion) =>
      ask(
        admin,
        course,
        "match_solutions",
        `QUESTIONS\n${allQuestions(asked)}\n\nDOCUMENT WITH SOLUTIONS\n${partHead(document.name, part.title)}\n\n${numberedText(portion)}`,
        (output, call) => ({
          found: solvedQuestions(
            matchSolutionsSchema.parse(output),
            asked,
            portion,
          ),
          call,
        }),
      ),
  );
  if (solved.kind !== "value") return solved;
  return {
    kind: "value",
    value: {
      part: part.id,
      solutions: solved.value.flatMap(({ found }) => found),
      calls: solved.value.map(({ call }) => call),
    },
  };
}
matchSolutions.maxRetries = RATE_LIMITED_STEP_RETRIES;
