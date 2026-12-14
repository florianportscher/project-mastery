"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { chapterPath } from "@/features/chapters";
import { askOwnQuestion, readOwnExercise } from "@/features/chapters/server";
import { sessionPath } from "@/features/session/domain/session-paths";
import { goOn } from "@/features/session/server/go-on";
import { chapterAbout, ownExercise } from "@/features/session/server/own-start";
import { loadOpenSessionRow } from "@/features/session/server/session-facts";
import { dailyLimitReason } from "@/features/usage/server";
import { getUser } from "@/lib/auth/user";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import { getTimeZone } from "@/lib/time-zone-server";
import { localDay } from "@/lib/time-zone";
import {
  parseActionInput,
  signedOut,
  type ActionResult,
} from "@/lib/validation/action";

const courseSchema = z.object({ courseId: z.uuid() });

const answerSchema = z.object({
  courseId: z.uuid(),
  sessionId: z.uuid(),
  /** What the Student said instead of answering. */
  rating: z.enum(["new", "seen", "can_do"]).nullable(),
  /** The chosen index per quick question; null is "I don't know". */
  answers: z.array(
    z.object({
      taskId: z.uuid(),
      choice: z.number().int().min(0).max(20).nullable(),
    }),
  ),
});

const questionSchema = z.object({
  courseId: z.uuid(),
  question: z.string().trim().min(1).max(4000),
});

const chapterAboutSchema = questionSchema.extend({
  kcIds: z.array(z.uuid()).max(6),
});

const photoSchema = z.object({
  courseId: z.uuid(),
  /** Storage paths in the Student's own Course folder. */
  photos: z.array(z.string().min(1).max(500)).min(1).max(4),
});

/** The reply to an own question, as the page shows it. */
export type OwnReply = {
  reply: string;
  materials: Array<{ id: string; name: string }>;
  kcIds: string[];
};

const today = async () => localDay(new Date(), await getTimeZone());

/**
 * Start on the plan page: opens a session, or goes on in the open one, at
 * its next step. Preparing its first step starts on the session page.
 */
export async function startSession(
  input: z.input<typeof courseSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(courseSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId } = parsed.data;
  const supabase = await createClient();
  if (!(await loadOpenSessionRow(supabase, courseId))) {
    const session = await supabase
      .from("sessions")
      .insert({ course_id: courseId, started_on: await today() });
    if (session.error) failed("Starting the session", session.error);
    // A new session starts fresh, even after a failed preparation.
    await goOn(supabase, courseId, await today(), { retry: true });
  }
  redirect(sessionPath(courseId));
}

/**
 * Takes the answers to the quick questions, or what the Student said
 * instead, and goes on: the preparation writes the chapter they shape, or
 * a task for who can already do it. Nothing here moves a level.
 */
export async function answerQuickQuestions(
  input: z.input<typeof answerSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(answerSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, sessionId, rating, answers } = parsed.data;
  const supabase = await createClient();

  const session = await loadOpenSessionRow(supabase, courseId);
  if (session?.id !== sessionId)
    return { ok: false, message: "This session is over. Start a new one." };
  const tasks = await supabase
    .from("tasks")
    .select("id, choices, answers(id)")
    .eq("session_id", sessionId)
    .eq("kind", "quick");
  if (tasks.error) failed("Loading the quick questions", tasks.error);
  const chosen = new Map(answers.map((a) => [a.taskId, a.choice]));
  const open = tasks.data.filter(
    (task) => task.answers.length === 0 && chosen.has(task.id),
  );
  if (open.length > 0) {
    // With a rating, the answers only mark the questions as done.
    const stored = await supabase.from("answers").insert(
      open.map((task) => {
        const choice = rating === null ? (chosen.get(task.id) ?? null) : null;
        const count = Array.isArray(task.choices) ? task.choices.length : 0;
        return {
          course_id: courseId,
          task_id: task.id,
          choice: choice !== null && choice < count ? choice : null,
        };
      }),
    );
    if (stored.error) failed("Storing the answers", stored.error);
  }
  const rated = await supabase
    .from("sessions")
    .update({ self_rating: rating })
    .eq("id", sessionId);
  if (rated.error) failed("Storing the rating", rated.error);
  redirect(sessionPath(courseId));
}

/** Try again after a failed preparation. */
export async function retryPreparation(
  input: z.input<typeof courseSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(courseSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  await goOn(await createClient(), parsed.data.courseId, await today(), {
    retry: true,
  });
  redirect(sessionPath(parsed.data.courseId));
}

/**
 * The Student's own question on the plan page: the reply from their
 * Materials, with page links, and the KCs it is about. Nothing is stored.
 */
export async function askOwn(
  input: z.input<typeof questionSchema>,
): Promise<ActionResult<OwnReply>> {
  const parsed = parseActionInput(questionSchema, input);
  if (!parsed.ok) return parsed;
  const user = await getUser();
  if (!user) return signedOut;
  const { courseId, question } = parsed.data;
  const outcome = await askOwnQuestion(
    await createClient(),
    { studentId: user.id, courseId },
    question,
  );
  if (outcome.kind === "reply")
    return {
      ok: true,
      data: {
        reply: outcome.reply,
        materials: outcome.materials,
        kcIds: outcome.kcIds,
      },
    };
  return {
    ok: false,
    message:
      outcome.kind === "daily-limit"
        ? dailyLimitReason
        : "The question could not be answered. Try again.",
  };
}

/** Write a chapter about it: opens the chapter about the own question. */
export async function writeChapterAbout(
  input: z.input<typeof chapterAboutSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(chapterAboutSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, question, kcIds } = parsed.data;
  const chapter = await chapterAbout(await createClient(), {
    courseId,
    today: await today(),
    question,
    kcIds,
  });
  if (!chapter)
    return {
      ok: false,
      message: "Your Materials hold nothing about this to write a chapter on.",
    };
  redirect(chapterPath(courseId, chapter.chapterId));
}

/** A photo of an exercise: it opens as a task. */
export async function sendExercise(
  input: z.input<typeof photoSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(photoSchema, input);
  if (!parsed.ok) return parsed;
  const user = await getUser();
  if (!user) return signedOut;
  const { courseId, photos } = parsed.data;
  // Only photos in the Student's own folder of this Course.
  if (photos.some((path) => !path.startsWith(`${user.id}/${courseId}/`)))
    return { ok: false, message: "These photos can't be read." };
  const supabase = await createClient();
  const read = await readOwnExercise(
    supabase,
    { studentId: user.id, courseId },
    photos,
  );
  if (read.kind === "daily-limit")
    return { ok: false, message: dailyLimitReason };
  if (read.kind !== "exercise")
    return {
      ok: false,
      message: "No exercise could be read from the photo. Try another one.",
    };
  if (read.kcIds.length === 0)
    return {
      ok: false,
      message: "This exercise is about nothing in your Materials.",
    };
  await ownExercise(supabase, {
    studentId: user.id,
    courseId,
    today: await today(),
    statement: read.statement,
    kcIds: read.kcIds,
    photos,
  });
  // The Student just asked for it, so an earlier failure doesn't hold it up.
  // The session page opens the task once its steps are prepared.
  await goOn(supabase, courseId, await today(), { retry: true });
  redirect(sessionPath(courseId));
}

const ratingSchema = z.object({
  courseId: z.uuid(),
  sessionId: z.uuid(),
  rating: z.number().int().min(1).max(5),
  note: z.string().trim().max(500),
});

/** Rates a session from 1 to 5 with a short note, on its closing page. */
export async function rateSession(
  input: z.input<typeof ratingSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(ratingSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, sessionId, rating, note } = parsed.data;
  const rated = await (
    await createClient()
  )
    .from("sessions")
    .update({ rating, rating_note: note === "" ? null : note })
    .eq("id", sessionId)
    .eq("course_id", courseId)
    .select("id");
  if (rated.error) failed("Storing the rating", rated.error);
  if (rated.data.length === 0)
    return { ok: false, message: "This session was not found." };
  return { ok: true, data: undefined };
}

/**
 * Go on to the tasks: the chapter counts as read from now on, so Continue
 * and the way back from the graph lead to the tasks. The graph is offered
 * once on the way.
 */
export async function goOnToTasks(
  input: z.input<typeof courseSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(courseSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId } = parsed.data;
  await goOn(await createClient(), courseId, await today(), {
    readChapter: true,
  });
  redirect(sessionPath(courseId, { afterChapter: true }));
}
