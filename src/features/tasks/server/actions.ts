"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import {
  mockExamPath,
  mockExamRunPath,
} from "@/features/tasks/domain/exam-paths";
import { taskPath } from "@/features/tasks/domain/task-paths";
import {
  handInMockExam,
  prepareMockExam,
  retryExamFeedback,
  saveExamAnswer,
  startMockExam,
} from "@/features/tasks/server/exam-runs";
import {
  correctAnswer,
  handInAnswer,
  judgeReadAgain,
  settleAnswer,
  type JudgeOutcome,
} from "@/features/tasks/server/answers";
import { askForHelp, showSolution } from "@/features/tasks/server/help";
import { improveAfterMistakes } from "@/features/tasks/server/mistakes";
import { dailyLimitReason } from "@/features/usage/server";
import { getUser } from "@/lib/auth/user";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import { localDay } from "@/lib/time-zone";
import { getTimeZone } from "@/lib/time-zone-server";
import {
  parseActionInput,
  signedOut,
  type ActionResult,
} from "@/lib/validation/action";

const MOST_PHOTOS = 4;

const taskSchema = z.object({ courseId: z.uuid(), taskId: z.uuid() });
const textSchema = z.string().trim().max(20000);
const answerSchema = taskSchema.extend({
  text: textSchema.nullable(),
  /** Paths in `course-files` the browser uploaded. */
  photos: z.array(z.string().max(300)).max(MOST_PHOTOS),
});

const failedCall = {
  ok: false,
  message: "That did not work. Please try again.",
} as const;

/** The paths under the Student's own folder for this Course only. */
const ownPhotos = (ownerId: string, courseId: string, paths: string[]) =>
  paths.every(
    (path) =>
      path.startsWith(`${ownerId}/${courseId}/answers/`) &&
      !path.includes(".."),
  );

/**
 * What a judged answer says to the page; an answer with verdicts starts the
 * improvement of its chapters in the background, after the reply.
 */
async function reply(
  outcome: JudgeOutcome,
  courseId: string,
  taskId: string,
): Promise<ActionResult> {
  switch (outcome.kind) {
    case "judged": {
      if (outcome.settled) afterSettled(taskId);
      revalidatePath(taskPath(courseId, taskId));
      return { ok: true, data: undefined };
    }
    case "unreadable":
      return {
        ok: false,
        message:
          "The photo could not be read. Take it again in better light, or type the answer.",
      };
    case "closed":
      return {
        ok: false,
        message: "This answer is already in. Reload the page.",
      };
    case "failed":
      return failedCall;
  }
}

/** Improves the chapters of what went wrong once the reply is sent. */
function afterSettled(taskId: string) {
  after(async () => {
    try {
      await improveAfterMistakes(await createClient(), taskId);
    } catch (error) {
      console.warn(
        `Improving after a mistake failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  });
}

async function today() {
  return localDay(new Date(), await getTimeZone());
}

/** Hands in an answer: typed text, photos, or both. */
export async function handIn(
  input: z.input<typeof answerSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(answerSchema, input);
  if (!parsed.ok) return parsed;
  const user = await getUser();
  if (!user) return signedOut;
  const { courseId, taskId, text, photos } = parsed.data;
  if (!ownPhotos(user.id, courseId, photos))
    return { ok: false, message: "Those photos can't be used." };
  if (!text && photos.length === 0)
    return { ok: false, message: "Type an answer or add a photo first." };
  const outcome = await handInAnswer(await createClient(), taskId, {
    text: text || null,
    photos,
    day: await today(),
  });
  return reply(outcome, courseId, taskId);
}

/** The one correction after the feedback. */
export async function correct(
  input: z.input<typeof answerSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(answerSchema, input);
  if (!parsed.ok) return parsed;
  const user = await getUser();
  if (!user) return signedOut;
  const { courseId, taskId, text, photos } = parsed.data;
  if (!ownPhotos(user.id, courseId, photos))
    return { ok: false, message: "Those photos can't be used." };
  if (!text && photos.length === 0)
    return { ok: false, message: "Type the correction or add a photo first." };
  const outcome = await correctAnswer(await createClient(), taskId, {
    text: text || null,
    photos,
    day: await today(),
  });
  return reply(outcome, courseId, taskId);
}

/** The Student fixed what the AI read from their photos. */
export async function correctReading(
  input: z.input<typeof taskSchema> & { read: string },
): Promise<ActionResult> {
  const parsed = parseActionInput(
    taskSchema.extend({
      read: textSchema.min(1, "Write what the photo shows."),
    }),
    input,
  );
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, taskId, read } = parsed.data;
  const outcome = await judgeReadAgain(await createClient(), taskId, {
    read,
    day: await today(),
  });
  return reply(outcome, courseId, taskId);
}

/** Leaves the answer as it is: what was judged counts. */
export async function leaveAnswer(
  input: z.input<typeof taskSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(taskSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, taskId } = parsed.data;
  await settleAnswer(await createClient(), taskId, await today());
  afterSettled(taskId);
  revalidatePath(taskPath(courseId, taskId));
  return { ok: true, data: undefined };
}

const helpSchema = taskSchema.extend({
  /** Null for "Give me a hint". */
  question: textSchema.nullable(),
  /** What the Student has written so far. */
  answer: textSchema,
});

/** A hint, or a side question while solving. */
export async function getHelp(
  input: z.input<typeof helpSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(helpSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, taskId, question, answer } = parsed.data;
  const outcome = await askForHelp(await createClient(), taskId, {
    question: question || null,
    answer,
  });
  revalidatePath(taskPath(courseId, taskId));
  switch (outcome.kind) {
    case "replied":
      return { ok: true, data: undefined };
    case "daily-limit":
      return { ok: false, message: dailyLimitReason };
    case "closed":
      return { ok: false, message: "This task is not available." };
    case "failed":
      return failedCall;
  }
}

/** Shows the solution, which is never refused. */
export async function openSolution(
  input: z.input<typeof taskSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(taskSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, taskId } = parsed.data;
  const shown = await showSolution(await createClient(), taskId, await today());
  if (!shown) return { ok: false, message: "This task is not available." };
  afterSettled(taskId);
  revalidatePath(taskPath(courseId, taskId));
  return { ok: true, data: undefined };
}

/** "That's not right": a verdict leaves the count. */
export async function disputeVerdict(
  input: z.input<typeof taskSchema> & { resultId: string },
): Promise<ActionResult> {
  const parsed = parseActionInput(
    taskSchema.extend({ resultId: z.uuid() }),
    input,
  );
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, taskId, resultId } = parsed.data;
  const { error } = await (
    await createClient()
  )
    .from("results")
    .update({ disputed: true })
    .eq("id", resultId);
  if (error) failed("Disputing a verdict", error);
  revalidatePath(taskPath(courseId, taskId));
  return { ok: true, data: undefined };
}
const runSchema = z.object({ courseId: z.uuid(), runId: z.uuid() });

/** Prepares a Mock exam of an old exam; its run's page follows. */
export async function prepareExam(
  input: z.input<typeof prepareSchema>,
): Promise<ActionResult<{ runId: string }>> {
  const parsed = parseActionInput(prepareSchema, input);
  if (!parsed.ok) return parsed;
  const user = await getUser();
  if (!user) return signedOut;
  const prepared = await prepareMockExam(await createClient(), parsed.data);
  if (!prepared)
    return {
      ok: false,
      message: "This Mock exam could not be prepared. Try again.",
    };
  revalidatePath(mockExamPath(parsed.data.courseId));
  return { ok: true, data: prepared };
}
const prepareSchema = z.object({
  courseId: z.uuid(),
  examId: z.uuid(),
  minutes: z.number().int().min(5).max(300),
});

/** Starts the clock. */
export async function startExam(
  input: z.input<typeof runSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(runSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, runId } = parsed.data;
  const day = localDay(new Date(), await getTimeZone());
  const started = await startMockExam(await createClient(), runId, day);
  revalidatePath(mockExamRunPath(courseId, runId));
  if (!started)
    return { ok: false, message: "This Mock exam can't be started." };
  return { ok: true, data: undefined };
}

/** Saves one task's answer while the clock runs. */
export async function saveAnswer(
  input: z.input<typeof saveSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(saveSchema, input);
  if (!parsed.ok) return parsed;
  const user = await getUser();
  if (!user) return signedOut;
  const { courseId, runId, taskId, text, photos } = parsed.data;
  const own = photos.every(
    (path) =>
      path.startsWith(`${user.id}/${courseId}/answers/`) &&
      !path.includes(".."),
  );
  if (!own) return { ok: false, message: "Those photos can't be used." };
  const saved = await saveExamAnswer(await createClient(), {
    runId,
    taskId,
    text: text || null,
    photos,
  });
  if (!saved)
    return { ok: false, message: "The time is over. Answers are closed." };
  return { ok: true, data: undefined };
}
const saveSchema = runSchema.extend({
  taskId: z.uuid(),
  text: z.string().max(20000),
  photos: z.array(z.string().max(300)).max(4),
});

/** Hands in; also what the browser does at zero. Handing in twice is fine. */
export async function handInExam(
  input: z.input<typeof runSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(runSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, runId } = parsed.data;
  await handInMockExam(await createClient(), runId);
  revalidatePath(mockExamRunPath(courseId, runId));
  return { ok: true, data: undefined };
}

/** Asks again for the feedback on a task whose call failed. */
export async function tryFeedbackAgain(
  input: z.input<typeof retrySchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(retrySchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, runId, taskId } = parsed.data;
  const outcome = await retryExamFeedback(await createClient(), taskId);
  revalidatePath(mockExamRunPath(courseId, runId));
  if (outcome !== "judged")
    return { ok: false, message: "That did not work. Please try again." };
  return { ok: true, data: undefined };
}
const retrySchema = runSchema.extend({ taskId: z.uuid() });
