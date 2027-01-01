"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { start } from "workflow/api";
import { getCourse, getMaterialList } from "@/features/courses/server";
import { isParseRunning } from "@/features/ingestion/server";
import {
  briefingCourse,
  briefingOpening,
  briefingReopened,
} from "@/features/tutoring/ai/briefing";
import {
  chapterFile,
  chapterPassages,
  type Mark,
} from "@/features/tutoring/domain/chapter";
import { isTaught } from "@/features/tutoring/domain/course-map";
import {
  openPassages,
  organisation,
} from "@/features/tutoring/domain/passages";
import { decidedGroups } from "@/features/tutoring/domain/exercise-groups";
import { withTwins } from "@/features/tutoring/domain/relevance";
import { isBefore, replyCutoff } from "@/features/tutoring/domain/session";
import {
  answerTaskSchema,
  askTutorSchema,
  changeTopicsSchema,
  courseActionSchema,
  waitForFilesSchema,
  followReadingSchema,
  markPassageSchema,
  sendMessageSchema,
  startTopicSchema,
  taskActionSchema,
  topicActionSchema,
} from "@/features/tutoring/schemas";
import {
  readCourseFiles,
  readFiles,
} from "@/features/tutoring/server/course-files";
import { continueBriefing } from "@/features/tutoring/server/briefing-store";
import { markPlan, startTurn } from "@/features/tutoring/server/briefing-turn";
import { loadChunks } from "@/features/tutoring/server/passages";
import {
  claimPreparation,
  holdPreparation,
  noteDeleted,
  noteUploading,
} from "@/features/tutoring/server/preparation-store";
import { noteHelp } from "@/features/tutoring/server/question-store";
import { goOnWithQuestion } from "@/features/tutoring/server/question-turn";
import { startPreparing } from "@/features/tutoring/server/start-preparing";
import {
  explain,
  giveUp,
  goToChapter,
  handInAnswer,
  nextTask,
  retryWork,
} from "@/features/tutoring/server/topic-tasks";
import {
  changedMeanwhile,
  goOnWithTopic,
  noteInTopic,
  nothingToTeach,
  startTopicWork,
  topicNotFound,
  type TopicInput,
} from "@/features/tutoring/server/topic-turn";
import {
  followCourse,
  followMaterial,
} from "@/features/tutoring/workflows/follow-material";
import { recordEvent } from "@/features/tracking/server";
import { getUser } from "@/lib/auth/user";
import { UNIQUE_VIOLATION } from "@/lib/supabase/error-codes";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import {
  parseActionInput,
  signedOut,
  type ActionResult,
} from "@/lib/validation/action";

const done = { ok: true, data: undefined } as const;
const refused = (message: string) => ({ ok: false, message }) as const;
const courseNotFound = refused("This course does not exist.");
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
  if (attempt !== null) {
    await recordEvent(supabase, {
      type: "preparation_requested",
      courseId,
      run: { kind: "prepare", id: courseId },
    });
    await startPreparing(supabase, courseId, attempt);
  }
  revalidatePath("/", "layout");
  return done;
}

/**
 * Changes the topics of one lecture as the Student wishes, in the background.
 * Only while they are up to date: an update makes them anew anyway.
 */
export async function changeTopics(input: {
  courseId: string;
  partId: string;
  wish: string;
}): Promise<ActionResult> {
  const parsed = parseActionInput(changeTopicsSchema, input);
  if (!parsed.ok) {
    return refused(parsed.fieldErrors?.wish?.[0] ?? parsed.message);
  }
  if (!(await getUser())) return signedOut;
  const { courseId, partId, wish } = parsed.data;
  const supabase = await createClient();
  const { map } = await readCourseFiles(supabase, courseId);
  if (!map?.parts.some(({ id, gone }) => id === partId && !gone)) {
    return refused("This lecture is no longer in your course.");
  }
  const attempt = await claimPreparation(supabase, courseId, {
    isChange: true,
  });
  if (attempt === null) {
    return refused("Your topics are being updated. Try again after that.");
  }
  await recordEvent(supabase, {
    type: "topics_change_requested",
    courseId,
    run: { kind: "prepare", id: courseId },
    data: { part: partId, wish },
  });
  await startPreparing(supabase, courseId, attempt, { part: partId, wish });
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

/** Updates the topics after a file was deleted, once the countdown is over. */
export async function followDeletion(input: {
  courseId: string;
}): Promise<ActionResult> {
  const parsed = parseActionInput(courseActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId } = parsed.data;
  if (!(await getCourse(courseId))) return courseNotFound;
  await noteDeleted(await createClient(), courseId);
  try {
    await start(followCourse, [courseId, null]);
  } catch (error) {
    console.error("Following a deletion failed:", error);
  }
  revalidatePath("/", "layout");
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
  const text = briefingCourse({
    courseName: course.name,
    map,
    organisation: organisation(map, openPassages(map, chunks, [])),
  });
  const opened = await supabase
    .from("sessions")
    .insert({
      course_id: courseId,
      kind: "briefing",
      messages: [{ role: "user", content: briefingOpening(text, today()) }],
    })
    .select("id, turn")
    .single();
  if (opened.error && opened.error.code !== UNIQUE_VIOLATION) {
    failed("Opening the briefing", opened.error);
  }
  const turn = opened.data
    ? { sessionId: opened.data.id, turn: opened.data.turn }
    : await continueBriefing(supabase, courseId, {
        message: (wasSaid) =>
          briefingReopened(
            today(),
            wasSaid(text) ? null : text,
            withTwins(map, plan?.notRelevant ?? []),
            decidedGroups(map, plan),
          ),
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
  const topic = map?.topics.find(({ id }) => id === topicId);
  if (!topic) return topicNotFound;
  if (!isTaught(topic)) return refused(nothingToTeach);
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

/**
 * Hands in the answer to the task, or what the Student explains; the tutor
 * judges it in the background.
 */
export async function answerTask(
  input: TopicInput & { taskId: string; answer: string },
): Promise<ActionResult> {
  const parsed = parseActionInput(answerTaskSchema, input);
  if (!parsed.ok) {
    return refused(parsed.fieldErrors?.answer?.[0] ?? parsed.message);
  }
  if (!(await getUser())) return signedOut;
  const { taskId, answer, ...topic } = parsed.data;
  return handInAnswer(await createClient(), topic, { taskId, answer });
}

/** Goes to the chapter without solving a task, or after having solved one. */
export async function requestChapter(input: TopicInput): Promise<ActionResult> {
  const parsed = parseActionInput(topicActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  return goToChapter(await createClient(), parsed.data);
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
  return retryWork(await createClient(), parsed.data);
}

/**
 * Lets the Student explain the topic from memory: after they read its chapter,
 * or later. Its question needs no model, so nobody waits for it.
 */
export async function beginExplaining(
  input: TopicInput,
): Promise<ActionResult> {
  const parsed = parseActionInput(topicActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  return explain(await createClient(), parsed.data);
}

/** Goes back to the chapter instead of explaining it. */
export async function readAgain(input: TopicInput): Promise<ActionResult> {
  const parsed = parseActionInput(topicActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  await noteInTopic(
    await createClient(),
    parsed.data,
    { step: "chapter" },
    { type: "chapter_reopened", from: ["explain"] },
  );
  return done;
}

/**
 * Asks for a new task: instead of explaining, after one that was solved with
 * help or given up, or in a topic that was left. One that is still open is
 * gone on with.
 */
export async function requestTask(input: TopicInput): Promise<ActionResult> {
  const parsed = parseActionInput(topicActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  return nextTask(await createClient(), parsed.data);
}

/** Ends a task that the Student can't solve, and shows them its solution. */
export async function giveUpTask(
  input: TopicInput & { taskId: string },
): Promise<ActionResult> {
  const parsed = parseActionInput(taskActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { taskId, ...topic } = parsed.data;
  return giveUp(await createClient(), topic, taskId);
}

/** Notes that the Student opened the chapter: help with an open task. */
export async function noteChapterOpened(
  input: TopicInput,
): Promise<ActionResult> {
  const parsed = parseActionInput(topicActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const supabase = await createClient();
  await noteHelp(supabase, parsed.data);
  await noteInTopic(supabase, parsed.data, null, { type: "chapter_reopened" });
  return done;
}

/** Leaves a topic before it is finished. The Student can come back to it. */
export async function leaveTopic(input: TopicInput): Promise<ActionResult> {
  const parsed = parseActionInput(topicActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  await noteInTopic(
    await createClient(),
    parsed.data,
    { step: "read" },
    { type: "topic_left", from: ["chapter", "explain", "practise"] },
  );
  return done;
}

/** The Student has seen what a later file brought to a topic. */
export async function markMaterialSeen(
  input: TopicInput,
): Promise<ActionResult> {
  const parsed = parseActionInput(topicActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const supabase = await createClient();
  const isThere = await noteInTopic(
    supabase,
    parsed.data,
    { materials_seen_at: new Date().toISOString() },
    { type: "new_material_seen" },
  );
  return isThere ? done : topicNotFound;
}

/** Asks the tutor anything about a topic; the reply comes in the background. */
export async function askTutor(
  input: TopicInput & { text: string },
): Promise<ActionResult> {
  const parsed = parseActionInput(askTutorSchema, input);
  if (!parsed.ok) {
    return refused(parsed.fieldErrors?.text?.[0] ?? parsed.message);
  }
  if (!(await getUser())) return signedOut;
  const { text, ...topic } = parsed.data;
  return goOnWithQuestion(await createClient(), topic, text);
}

/** Asks for the reply to the last question again after it failed. */
export async function retryQuestion(input: TopicInput): Promise<ActionResult> {
  const parsed = parseActionInput(topicActionSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  return goOnWithQuestion(await createClient(), parsed.data);
}
