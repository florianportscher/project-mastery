import "server-only";
import {
  checkedMap,
  partsToCheck,
} from "@/features/tutoring/domain/checked-map";
import {
  isInPlace,
  MAP_FILE,
  uncovered,
  type CourseMap,
  type Part,
  type Place,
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
  inFixedOrder,
  joinedCourse,
  joinText,
  placedQuestions,
  questionLines,
  solvedQuestions,
  topicsText,
  type Placed,
  type Solved,
} from "@/features/tutoring/domain/joined-course";
import { passagesOf, type Passage } from "@/features/tutoring/domain/passages";
import {
  cutTopicsSchema,
  foundPartsSchema,
  joinPartsSchema,
  listTasksSchema,
  matchSolutionsSchema,
  partHead,
  placeQuestionsSchema,
} from "@/features/tutoring/domain/preparation-calls";
import {
  deleteAnswers,
  deleteCourseAnswers,
  deletePlan,
  writeCourseFile,
} from "@/features/tutoring/server/course-files";
import { loadChunks } from "@/features/tutoring/server/passages";
import { recordEvent } from "@/features/tracking/server";
import { RATE_LIMITED_STEP_RETRIES } from "@/features/usage/server";
import {
  ask,
  askAll,
  eventOf,
  type Answer,
  type Course,
} from "@/features/tutoring/workflows/ask-preparation";
import { createAdminClient } from "@/lib/supabase/admin";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/**
 * The steps of `prepare-course.ts`. Each runs on the admin client, since no
 * Student is signed in, and starts with `openCourse`, which finds the owner
 * every query is scoped to and stops work that is no longer the Course's.
 */

export type Preparation = {
  courseId: string;
  /** Null for the work on one Material before the preparation starts. */
  attempt: number | null;
};

/** The Course, if this work still counts; notes what it does now. */
async function openCourse(
  admin: AdminSupabase,
  { courseId, attempt }: Preparation,
  progress?: string,
): Promise<Course | null> {
  if (attempt === null) {
    const [course, preparation] = await Promise.all([
      admin.from("courses").select("owner").eq("id", courseId).maybeSingle(),
      admin
        .from("preparations")
        .select("status")
        .eq("course_id", courseId)
        .maybeSingle(),
    ]);
    if (course.error) failed("Loading the Course", course.error);
    if (preparation.error) failed("Loading the preparation", preparation.error);
    // One that runs looks at every Material itself, and after it nothing uses
    // what this would find.
    const isLate = ["running", "ready"].includes(
      preparation.data?.status ?? "",
    );
    return course.data && !isLate
      ? { id: courseId, owner: course.data.owner }
      : null;
  }
  const { data, error } = await admin
    .from("preparations")
    .update({
      heartbeat_at: new Date().toISOString(),
      ...(progress && { progress }),
    })
    .eq("course_id", courseId)
    .eq("attempt", attempt)
    .eq("status", "running")
    .select("owner")
    .maybeSingle();
  if (error) failed("Loading the preparation", error);
  return data && { id: courseId, owner: data.owner };
}

/** The Materials to prepare from; null when it was superseded. */
export async function startPreparation(
  run: Preparation,
): Promise<SourceDocument[] | null> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run, "Looking through your materials");
  if (!course) return null;
  const { data, error } = await admin
    .from("materials")
    .select("id, name")
    .eq("course_id", course.id)
    .eq("owner", course.owner)
    .eq("parse_status", "parsed");
  if (error) failed("Loading the Materials", error);
  const documents = inFixedOrder(data).map(({ id, name }, index) => ({
    id: `D${index + 1}`,
    materialId: id,
    name,
  }));
  await recordEvent(admin, {
    ...eventOf(course),
    type: "preparation_started",
    data: { materials: documents.map(({ name }) => name) },
  });
  return documents;
}

const loadDocument = async (
  admin: AdminSupabase,
  { id, owner }: Course,
  document: SourceDocument,
): Promise<Passage[]> =>
  passagesOf(
    [document],
    await loadChunks(admin, id, { owner, materialId: document.materialId }),
  );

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

/** The topics of a lecture or a portion of it (task `cut_topics`). */
export async function cutTopics(
  run: Preparation,
  document: SourceDocument,
  part: PartToRead,
  portion: { from: number; to: number },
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
    `${partHead(document.name, part.title)}\n\n${numberedText(passages)}`,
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
 * One Course of the parts of all Materials (task `join_parts`). A single
 * lecture without a printed plan needs no call.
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
  const text = joinText(files);
  if (text === null) {
    const alone = { order: [], same: [], announced: [] };
    return { kind: "value", value: joinedCourse(documents, files, alone, []) };
  }
  return ask(admin, course, "join_parts", text, (output, call) =>
    joinedCourse(documents, files, joinPartsSchema.parse(output), [call]),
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
 * The topics that an exam or a sheet tests (task `place_questions`). With
 * `forgotten`, it asks about these questions alone, and needs all of them.
 */
export async function placeQuestions(
  run: Preparation,
  map: CourseMap,
  part: Part,
  forgotten?: string[],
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
  const sent = passages.filter(({ label }) => label !== "solution");
  const wanted = map.questions.filter(
    (question) =>
      question.part === part.id &&
      (!forgotten || forgotten.includes(question.id)),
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
    .filter(({ questions }) => questions.length > 0);
  const placed = await askAll(portions, ({ portion, questions }) =>
    ask(
      admin,
      course,
      "place_questions",
      `${topicsText(map)}\n\nEXAM OR SHEET\n${partHead(document.name, part.title)}\n\n${numberedText(portion)}\n\nQUESTIONS\n${questionLines(questions)}`,
      (output, call) => {
        const found = placedQuestions(
          placeQuestionsSchema.parse(output),
          map,
          questions,
        );
        if (forgotten && found.length < questions.length) {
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
  const { document, passages } = await loadPart(admin, course, map, part);
  const solved = await askAll(
    portionsOf(passages, MOST_TASK_CHARS),
    (portion) =>
      ask(
        admin,
        course,
        "match_solutions",
        `QUESTIONS\n${allQuestions(map)}\n\nDOCUMENT WITH SOLUTIONS\n${partHead(document.name, part.title)}\n\n${numberedText(portion)}`,
        (output, call) => ({
          found: solvedQuestions(
            matchSolutionsSchema.parse(output),
            map,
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

export async function finishPreparation(
  run: Preparation,
  found: CourseMap,
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return;
  const wanted = partsToCheck(found).map(({ place }) => place.document);
  const passages = await Promise.all(
    found.documents
      .filter(({ id }) => wanted.includes(id))
      .map((document) => loadDocument(admin, course, document)),
  );
  const map = checkedMap(found, passages.flat());
  await writeCourseFile(admin, course, MAP_FILE, JSON.stringify(map, null, 1));
  // Before the end: once the Course is ready, this step runs no second time.
  // The answers about each Material stay, for a preparation with new ones.
  await deleteCourseAnswers(admin, course);
  await deletePlan(admin, course);
  await endPreparation(admin, run, { status: "ready", failure: null });
  await recordEvent(admin, {
    ...eventOf(course),
    type: "preparation_finished",
    data: {
      topics: map.topics.length,
      announced: map.announced.map(({ title }) => title),
      questions: map.questions.length,
      uncovered: map.questions.filter(uncovered).map(({ label }) => label),
    },
  });
}

/**
 * Ends the preparation with a reason for the Student. With `startOver`, the
 * answers so far led to it, so the next attempt asks for all of them again.
 */
export async function failPreparation(
  run: Preparation,
  reason: string,
  startOver: boolean,
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return;
  if (startOver) await deleteAnswers(admin, course);
  await endPreparation(admin, run, { status: "failed", failure: reason });
  await recordEvent(admin, {
    ...eventOf(course),
    type: "preparation_failed",
    data: { reason },
  });
}

async function endPreparation(
  admin: AdminSupabase,
  { courseId, attempt }: Preparation,
  end: { status: "ready" | "failed"; failure: string | null },
): Promise<void> {
  const { error } = await admin
    .from("preparations")
    .update({ ...end, progress: null })
    .eq("course_id", courseId)
    .eq("attempt", attempt!);
  if (error) failed("Ending the preparation", error);
}
