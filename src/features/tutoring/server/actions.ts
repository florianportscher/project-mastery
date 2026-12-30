"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { start } from "workflow/api";
import { getCourse, getMaterialList } from "@/features/courses/server";
import { isParseRunning } from "@/features/ingestion";
import {
  briefingOpening,
  briefingReopened,
} from "@/features/tutoring/ai/briefing";
import {
  chapterFile,
  chapterPassages,
  type Mark,
} from "@/features/tutoring/domain/chapter";
import type { Plan } from "@/features/tutoring/domain/plan";
import {
  openPassages,
  organisation,
} from "@/features/tutoring/domain/passages";
import {
  isBefore,
  replyCutoff,
  replyStopped,
} from "@/features/tutoring/domain/session";
import {
  answerTaskSchema,
  courseActionSchema,
  waitForFilesSchema,
  followReadingSchema,
  markPassageSchema,
  sendMessageSchema,
  startTopicSchema,
  topicActionSchema,
} from "@/features/tutoring/schemas";
import {
  PLAN_FILE,
  readCourseFiles,
  readFiles,
} from "@/features/tutoring/server/course-files";
import {
  continueBriefing,
  type StartedTurn,
} from "@/features/tutoring/server/briefing-store";
import { loadChunks } from "@/features/tutoring/server/passages";
import {
  claimPreparation,
  holdPreparation,
  noteUploading,
} from "@/features/tutoring/server/preparation-store";
import { getTask } from "@/features/tutoring/server/topic";
import {
  changedMeanwhile,
  goOnWithTopic,
  startTopicWork,
} from "@/features/tutoring/server/topic-turn";
import { followMaterial } from "@/features/tutoring/workflows/follow-material";
import { prepareCourse as prepareWorkflow } from "@/features/tutoring/workflows/prepare-course";
import { tutorTurn } from "@/features/tutoring/workflows/tutor-turn";
import { recordEvent } from "@/features/tracking/server";
import { getUser } from "@/lib/auth/user";
import { UNIQUE_VIOLATION } from "@/lib/supabase/error-codes";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import type { Supabase } from "@/lib/supabase/types";
import {
  parseActionInput,
  signedOut,
  type ActionResult,
} from "@/lib/validation/action";

const done = { ok: true, data: undefined } as const;
const refused = (message: string) => ({ ok: false, message }) as const;
const courseNotFound = refused("This course does not exist.");
const topicNotFound = refused("This topic does not exist.");
const tutorBusy = refused("The tutor is still replying.");

/**
 * Prepares the Course from its parsed Materials without waiting for the
 * countdown, or tries again after a failure. While a preparation runs, or
 * once it is ready, it does nothing, so a second press starts no second one.
 */
export async function prepareCourse(input: {
  courseId: string;
}): Promise<ActionResult> {
  const parsed = parseActionInput(courseActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId } = parsed.data;
  if (!(await getCourse(courseId))) return courseNotFound;
  const materials = await getMaterialList(courseId);
  if (materials.some(({ parse }) => isParseRunning(parse))) {
    return refused("Wait until all materials are read.");
  }
  if (!materials.some(({ parse }) => parse.status === "parsed")) {
    return refused("Upload your materials first.");
  }

  const supabase = await createClient();
  const attempt = await claimPreparation(supabase, courseId);
  if (attempt === null) {
    revalidatePath("/", "layout");
    return done;
  }
  await recordEvent(supabase, {
    type: "preparation_requested",
    courseId,
    run: { kind: "prepare", id: courseId },
  });
  try {
    await start(prepareWorkflow, [courseId, attempt]);
  } catch (error) {
    console.error("Starting the preparation failed:", error);
    const undone = await supabase
      .from("preparations")
      .update({
        status: "failed",
        failure: "The preparation could not start. Try again.",
      })
      .eq("course_id", courseId)
      .eq("attempt", attempt);
    if (undone.error) failed("Recording the failed start", undone.error);
  }
  revalidatePath("/", "layout");
  return done;
}

/**
 * Keeps the preparation from starting by itself: more files are coming. While
 * they are being uploaded (`isUploading`), only for that long.
 */
export async function waitForFiles(input: {
  courseId: string;
  isUploading?: boolean;
}): Promise<ActionResult> {
  const parsed = parseActionInput(waitForFilesSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, isUploading } = parsed.data;
  if (!(await getCourse(courseId))) return courseNotFound;
  const hold = isUploading ? noteUploading : holdPreparation;
  await hold(await createClient(), courseId);
  revalidatePath("/", "layout");
  return done;
}

/**
 * Prepares a Material that is being read, up to the preparation of its
 * Course, in the background. When that can't start, the Student still has the
 * button to prepare the Course.
 */
export async function followReading(
  ...[inCourse, material]: [courseId: string, materialId: string]
): Promise<ActionResult> {
  const parsed = parseActionInput(followReadingSchema, {
    courseId: inCourse,
    materialId: material,
  });
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, materialId } = parsed.data;
  const [course, materials] = await Promise.all([
    getCourse(courseId),
    getMaterialList(courseId),
  ]);
  if (!course || !materials.some(({ id }) => id === materialId)) {
    return courseNotFound;
  }
  try {
    await start(followMaterial, [courseId, materialId]);
  } catch (error) {
    console.error("Following a Material failed:", error);
  }
  return done;
}

const today = () => new Date().toISOString().slice(0, 10);

/** Opens the briefing, or goes on with it to change the plan. */
export async function openBriefing(input: {
  courseId: string;
}): Promise<ActionResult> {
  const parsed = parseActionInput(courseActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId } = parsed.data;
  const course = await getCourse(courseId);
  if (!course) return courseNotFound;
  const supabase = await createClient();
  const { map, plan } = await readCourseFiles(supabase, courseId);
  if (!map) return refused("Prepare this course first.");

  const chunks = await loadChunks(supabase, courseId);
  const opening = briefingOpening({
    courseName: course.name,
    map,
    organisation: organisation(map, openPassages(map, chunks, [])),
    today: today(),
  });
  const opened = await supabase
    .from("sessions")
    .insert({
      course_id: courseId,
      kind: "briefing",
      messages: [{ role: "user", content: opening }],
    })
    .select("id, turn")
    .single();
  if (opened.error && opened.error.code !== UNIQUE_VIOLATION) {
    failed("Opening the briefing", opened.error);
  }
  const turn = opened.data
    ? { sessionId: opened.data.id, turn: opened.data.turn }
    : await continueBriefing(supabase, courseId, {
        message: briefingReopened(today()),
      });
  // A second press while the first one's reply is on its way.
  if (turn === "busy") return done;
  if (!turn) return courseNotFound;
  // The plan is open again, also after a reload, until they confirm it.
  if (plan?.confirmed) await markPlan(supabase, courseId, plan, false);
  await recordEvent(supabase, {
    type: "briefing_opened",
    courseId,
    run: { kind: "session", id: turn.sessionId },
  });
  await startTurn(supabase, turn);
  return done;
}

/** Sends the Student's message; the reply comes in the background. */
export async function sendMessage(input: {
  courseId: string;
  text: string;
}): Promise<ActionResult> {
  const parsed = parseActionInput(sendMessageSchema, input);
  if (!parsed.ok) {
    return refused(parsed.fieldErrors?.text?.[0] ?? parsed.message);
  }
  if (!(await getUser())) return signedOut;
  const { courseId, text } = parsed.data;
  const supabase = await createClient();
  const turn = await continueBriefing(supabase, courseId, {
    message: text,
    visible: true,
  });
  if (turn === "busy") return tutorBusy;
  if (!turn) return courseNotFound;
  await recordEvent(supabase, {
    type: "message_sent",
    courseId,
    run: { kind: "session", id: turn.sessionId },
    data: { text },
  });
  await startTurn(supabase, turn);
  return done;
}

/** Asks for the reply again after it failed. */
export async function retryReply(input: {
  courseId: string;
}): Promise<ActionResult> {
  const parsed = parseActionInput(courseActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId } = parsed.data;
  const supabase = await createClient();
  const turn = await continueBriefing(supabase, courseId, {});
  if (turn === "busy") return done;
  if (!turn) return courseNotFound;
  await recordEvent(supabase, {
    type: "reply_requested",
    courseId,
    run: { kind: "session", id: turn.sessionId },
  });
  await startTurn(supabase, turn);
  return done;
}

/** Starts the reply; one that cannot start shows as failed at once. */
async function startTurn(
  supabase: Supabase,
  { sessionId, turn, chat = [] }: StartedTurn,
): Promise<void> {
  try {
    await start(tutorTurn, [sessionId, turn]);
  } catch (error) {
    console.error("Starting the tutor's reply failed:", error);
    const undone = await supabase
      .from("sessions")
      .update({ working: false, chat: [...chat, replyStopped] })
      .eq("id", sessionId)
      .eq("turn", turn);
    if (undone.error) failed("Recording the failed start", undone.error);
  }
  revalidatePath("/", "layout");
}

async function markPlan(
  supabase: Supabase,
  courseId: string,
  plan: Plan,
  confirmed: boolean,
): Promise<void> {
  const { error } = await supabase
    .from("course_files")
    .update({ content: JSON.stringify({ ...plan, confirmed }, null, 1) })
    .eq("course_id", courseId)
    .eq("name", PLAN_FILE);
  if (error) failed("Marking the plan", error);
}

/** The Student agrees to the plan as it is shown. */
export async function confirmPlan(input: {
  courseId: string;
}): Promise<ActionResult> {
  const parsed = parseActionInput(courseActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId } = parsed.data;
  const supabase = await createClient();
  const [{ plan }, session] = await Promise.all([
    readCourseFiles(supabase, courseId),
    supabase
      .from("sessions")
      .select("id, working, heartbeat_at")
      .eq("course_id", courseId)
      .eq("kind", "briefing")
      .maybeSingle(),
  ]);
  if (session.error) failed("Loading the briefing", session.error);
  if (!plan || !session.data) return refused("There is no plan yet.");
  // The reply on its way may change the plan the Student sees.
  const { working, heartbeat_at } = session.data;
  if (working && !isBefore(heartbeat_at, replyCutoff())) return tutorBusy;
  await markPlan(supabase, courseId, plan, true);
  await recordEvent(supabase, {
    type: "plan_confirmed",
    courseId,
    run: { kind: "session", id: session.data.id },
  });
  revalidatePath("/", "layout");
  return done;
}

type TopicInput = { courseId: string; topicId: string };

/** Begins a topic: with a task to try, or with its chapter at once. */
export async function startTopic(
  input: TopicInput & { with: "try" | "chapter" },
): Promise<ActionResult> {
  const parsed = parseActionInput(startTopicSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, topicId, with: first } = parsed.data;
  const supabase = await createClient();
  const { map, plan } = await readCourseFiles(supabase, courseId);
  if (!map?.topics.some(({ id }) => id === topicId)) return topicNotFound;
  if (!plan?.confirmed) return refused("Confirm your plan first.");
  const opened = await supabase
    .from("sessions")
    .insert({ course_id: courseId, kind: "topic", topic: topicId, step: first })
    .select("id, turn")
    .single();
  // A second press, or another tab: the topic is already begun.
  if (opened.error?.code === UNIQUE_VIOLATION) {
    revalidatePath("/", "layout");
    return done;
  }
  if (opened.error) failed("Beginning the topic", opened.error);
  await startTopicWork(
    supabase,
    { courseId, topicId, sessionId: opened.data.id, turn: opened.data.turn },
    { kind: first === "try" ? "task" : "chapter" },
    { type: "topic_opened", data: { with: first } },
  );
  return done;
}

/** The task as the Student sees it under the plan of now. */
async function openTask(supabase: Supabase, { courseId, topicId }: TopicInput) {
  const files = await readCourseFiles(supabase, courseId);
  return getTask(supabase, courseId, topicId, files);
}

/** Hands in the answer to the task; the tutor checks it in the background. */
export async function answerTask(
  input: TopicInput & { taskId: string; answer: string },
): Promise<ActionResult> {
  const parsed = parseActionInput(answerTaskSchema, input);
  if (!parsed.ok) {
    return refused(parsed.fieldErrors?.answer?.[0] ?? parsed.message);
  }
  if (!(await getUser())) return signedOut;
  const { taskId, answer, ...topic } = parsed.data;
  const supabase = await createClient();
  return goOnWithTopic(supabase, topic, async ({ step }) => {
    const task = await openTask(supabase, topic);
    if (step !== "try" || task?.id !== taskId || task.answer !== null) {
      return changedMeanwhile;
    }
    return {
      job: { kind: "answer" },
      event: { type: "task_answered", data: { answer } },
      store: async () => {
        const { data, error } = await supabase
          .from("tasks")
          .update({ answer, answered_at: new Date().toISOString() })
          .eq("id", taskId)
          .is("answer", null)
          .select("id");
        if (error) failed("Storing the answer", error);
        return data.length > 0;
      },
    };
  });
}

/** Goes to the chapter without solving a task, or after having solved one. */
export async function requestChapter(input: TopicInput): Promise<ActionResult> {
  const parsed = parseActionInput(topicActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, topicId } = parsed.data;
  const supabase = await createClient();
  return goOnWithTopic(supabase, parsed.data, async ({ step }) => {
    const name = chapterFile(topicId);
    const { [name]: chapter } = await readFiles(supabase, courseId, [name]);
    if (chapter !== undefined) return changedMeanwhile;
    return {
      job: { kind: "chapter" },
      // A topic that is solved stays so.
      step: step === "try" ? "chapter" : undefined,
      event: { type: step === "try" ? "try_skipped" : "chapter_requested" },
    };
  });
}

/** Says that a passage of the chapter is unclear, wrong or too long. */
export async function markPassage(
  input: TopicInput & { passage: string; mark: Mark; note: string },
): Promise<ActionResult> {
  const parsed = parseActionInput(markPassageSchema, input);
  if (!parsed.ok) {
    return refused(parsed.fieldErrors?.note?.[0] ?? parsed.message);
  }
  if (!(await getUser())) return signedOut;
  const { courseId, topicId, passage, mark, note } = parsed.data;
  const supabase = await createClient();
  return goOnWithTopic(supabase, { courseId, topicId }, async () => {
    const name = chapterFile(topicId);
    const { [name]: chapter } = await readFiles(supabase, courseId, [name]);
    const isThere = chapterPassages(chapter ?? "").some(
      ({ source }) => source === passage,
    );
    if (!isThere) return changedMeanwhile;
    return {
      job: { kind: "passage", passage, mark, note },
      event: { type: "passage_marked", data: { passage, mark, note } },
    };
  });
}

/** Does the work again that failed or died. */
export async function retryTopic(input: TopicInput): Promise<ActionResult> {
  const parsed = parseActionInput(topicActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, topicId } = parsed.data;
  const supabase = await createClient();
  return goOnWithTopic(supabase, parsed.data, async ({ step }) => {
    const event = { type: "topic_retried" } as const;
    if (step === "try") {
      const task = await openTask(supabase, { courseId, topicId });
      if (!task) return { job: { kind: "task" }, event };
      if (!task.answer) return done;
      return { job: { kind: "answer" }, event };
    }
    const name = chapterFile(topicId);
    const { [name]: chapter } = await readFiles(supabase, courseId, [name]);
    return chapter === undefined ? { job: { kind: "chapter" }, event } : done;
  });
}

/** The Student has read the chapter to its end. */
export async function finishReading(input: TopicInput): Promise<ActionResult> {
  const parsed = parseActionInput(topicActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, topicId } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sessions")
    .update({ step: "read" })
    .eq("course_id", courseId)
    .eq("kind", "topic")
    .eq("topic", topicId)
    .eq("step", "chapter")
    .select("id");
  if (error) failed("Finishing the chapter", error);
  const [session] = data;
  if (session) {
    await recordEvent(supabase, {
      type: "chapter_read",
      courseId,
      run: { kind: "topic", id: session.id },
      data: { topic: topicId },
    });
  }
  revalidatePath("/", "layout");
  return done;
}
