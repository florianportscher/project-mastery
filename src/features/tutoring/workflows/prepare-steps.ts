import "server-only";
import {
  cutTopicsCallSettings,
  findPartsCallSettings,
  joinPartsCallSettings,
  listTasksCallSettings,
  matchSolutionsCallSettings,
  placeQuestionsCallSettings,
} from "@/features/tutoring/ai/preparation";
import {
  MAP_FILE,
  uncovered,
  type CourseMap,
  type Part,
  type SourceDocument,
} from "@/features/tutoring/domain/course-map";
import {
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
  partQuestions,
  placedQuestions,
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
  type PreparationTask,
} from "@/features/tutoring/domain/preparation-calls";
import {
  answerFile,
  deleteAnswers,
  deleteCourseAnswers,
  deletePlan,
  readAnswer,
  writeAnswer,
  writeCourseFile,
} from "@/features/tutoring/server/course-files";
import { loadChunks } from "@/features/tutoring/server/passages";
import { recordEvent } from "@/features/tracking/server";
import {
  meteredStream,
  RATE_LIMITED_STEP_RETRIES,
  withOwnSettings,
} from "@/features/usage/server";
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

/** What a model call came to. */
export type Answer<T> =
  | { kind: "value"; value: T }
  /** The call failed or its answer has the wrong form. */
  | { kind: "useless" }
  | { kind: "limit"; reason: string }
  | { kind: "gone" };

type Course = { id: string; owner: string };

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

const eventOf = ({ id, owner }: Course) => ({
  studentId: owner,
  courseId: id,
  run: { kind: "prepare" as const, id },
});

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

/** The questions of a sheet, an exam or a lecture (task `list_tasks`). */
export async function listTasks(
  run: Preparation,
  document: SourceDocument,
  part: PartToRead,
): Promise<Answer<Pick<FilePart, "questions"> & { call: string }>> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return { kind: "gone" };
  const passages = passagesIn(
    await loadDocument(admin, course, document),
    part.place,
  );
  // Of a lecture its exercises are enough, and nobody here needs a solution.
  const sent = passages.filter((passage) =>
    part.portions.length > 0
      ? isExercise(passage)
      : passage.label !== "solution",
  );
  return ask(
    admin,
    course,
    "list_tasks",
    `${partHead(document.name, part.title)}\n\n${numberedText(sent)}`,
    (output, call) => ({
      questions: questionsOf(listTasksSchema.parse(output), passages),
      call,
    }),
  );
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

/** The topics that an exam or a sheet tests (task `place_questions`). */
export async function placeQuestions(
  run: Preparation,
  map: CourseMap,
  part: Part,
): Promise<Answer<{ part: string; call: string; questions: Placed }>> {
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
  return ask(
    admin,
    course,
    "place_questions",
    `${topicsText(map)}\n\nEXAM OR SHEET\n${partHead(document.name, part.title)}\n\n${numberedText(sent)}\n\nQUESTIONS\n${partQuestions(map, part)}`,
    (output, call) => ({
      part: part.id,
      call,
      questions: placedQuestions(placeQuestionsSchema.parse(output), map, part),
    }),
  );
}
placeQuestions.maxRetries = RATE_LIMITED_STEP_RETRIES;

/** The questions that printed solutions answer (task `match_solutions`). */
export async function matchSolutions(
  run: Preparation,
  map: CourseMap,
  part: Part,
): Promise<Answer<{ part: string; call: string; solutions: Solved }>> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return { kind: "gone" };
  const { document, passages } = await loadPart(admin, course, map, part);
  return ask(
    admin,
    course,
    "match_solutions",
    `QUESTIONS\n${allQuestions(map)}\n\nDOCUMENT WITH SOLUTIONS\n${partHead(document.name, part.title)}\n\n${numberedText(passages)}`,
    (output, call) => ({
      part: part.id,
      call,
      solutions: solvedQuestions(
        matchSolutionsSchema.parse(output),
        map,
        passages,
      ),
    }),
  );
}
matchSolutions.maxRetries = RATE_LIMITED_STEP_RETRIES;

export async function finishPreparation(
  run: Preparation,
  map: CourseMap,
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return;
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

const CALLS = {
  find_parts: { settings: findPartsCallSettings, about: "material" },
  cut_topics: { settings: cutTopicsCallSettings, about: "material" },
  list_tasks: { settings: listTasksCallSettings, about: "material" },
  join_parts: { settings: joinPartsCallSettings, about: "course" },
  place_questions: { settings: placeQuestionsCallSettings, about: "course" },
  match_solutions: { settings: matchSolutionsCallSettings, about: "course" },
} as const satisfies Record<PreparationTask, object>;

class CallFailed extends Error {}

/**
 * One call of the preparation with one user message, read by `read`, which
 * also gets the call's id. A good answer is stored under exactly what was
 * sent. So the work on a Material before the preparation counts for it, and
 * an attempt after a failure makes only the calls that are missing. A call
 * that sends something else, such as with a developer's changed settings, is
 * made.
 */
async function ask<T>(
  admin: AdminSupabase,
  course: Course,
  task: PreparationTask,
  prompt: string,
  read: (output: unknown, call: string) => T,
): Promise<Answer<T>> {
  const { settings, about } = CALLS[task];
  const call = await withOwnSettings(admin, course.owner, task, {
    ...settings(),
    prompt,
  } as Parameters<typeof meteredStream>[2]);
  const file = answerFile(
    about,
    task,
    call.model,
    String(call.reasoning),
    String(call.instructions),
    prompt,
  );
  const earlier = await readAnswer(admin, course, file);
  if (earlier !== undefined) {
    try {
      const value = read(earlier.output, earlier.call);
      await recordEvent(admin, {
        ...eventOf(course),
        type: "answer_reused",
        data: { task, call: earlier.call },
      });
      return { kind: "value", value };
    } catch (error) {
      // Stored by a version of the app that asked for another form.
      if (!isUnusable(error)) throw error;
    }
  }
  try {
    const result = await meteredStream(
      admin,
      {
        studentId: course.owner,
        task,
        courseId: course.id,
        run: { kind: "prepare", id: course.id },
        callFailed: (error) => {
          throw new CallFailed(String(error), { cause: error });
        },
      },
      call,
    );
    if (!result.ok) return { kind: "limit", reason: result.reason };
    const output = await result.output.catch((error: unknown) => {
      throw new CallFailed(String(error), { cause: error });
    });
    const value = read(output, result.callId);
    await writeAnswer(admin, course, file, { call: result.callId, output });
    return { kind: "value", value };
  } catch (error) {
    if (!(error instanceof CallFailed) && !isUnusable(error)) throw error;
    console.error(`The ${task} call gave nothing usable:`, error);
    return { kind: "useless" };
  }
}

/** An answer of the wrong form (Zod's error), or one that code refused. */
const isUnusable = (error: unknown) =>
  error instanceof UnusableAnswer ||
  (error instanceof Error && error.name === "ZodError");
