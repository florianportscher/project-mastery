"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  chapterKcs,
  chapterPath,
  knowledgeFrom,
  quickQuestionKcs,
} from "@/features/chapters";
import { startChapter } from "@/features/chapters/server";
import { sessionPath } from "@/features/session/domain/session-paths";
import { loadChapterKcsInput } from "@/features/session/server/next-kcs";
import { writeQuickQuestions } from "@/features/tasks/server";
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

const startSchema = z.object({ courseId: z.uuid() });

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

/**
 * Starts a session in a Course: asks one or two quick questions about what
 * comes next and goes to them. An open session just goes on. When the
 * questions cannot be made, the session still opens, and the Student can
 * say how well they know it instead.
 */
export async function startSession(
  input: z.input<typeof startSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(startSchema, input);
  if (!parsed.ok) return parsed;
  const user = await getUser();
  if (!user) return signedOut;
  const { courseId } = parsed.data;
  const supabase = await createClient();

  const open = await supabase
    .from("sessions")
    .select("id")
    .eq("course_id", courseId)
    .is("finished_at", null)
    .maybeSingle();
  if (open.error) failed("Loading the open session", open.error);
  if (open.data) redirect(sessionPath(courseId));

  const kcs = await loadChapterKcsInput(supabase, courseId);
  const { next, basics } = kcs
    ? quickQuestionKcs(kcs)
    : { next: [], basics: [] };
  if (next.length === 0)
    return {
      ok: false,
      message: "There is nothing left to learn in the plan.",
    };

  const session = await supabase
    .from("sessions")
    .insert({
      course_id: courseId,
      started_on: localDay(new Date(), await getTimeZone()),
    })
    .select("id")
    .single();
  if (session.error) failed("Starting the session", session.error);
  const outcome = await writeQuickQuestions(supabase, {
    studentId: user.id,
    courseId,
    sessionId: session.data.id,
    next,
    basics,
  });
  if (outcome === "daily-limit") {
    await supabase
      .from("sessions")
      .update({ finished_at: new Date().toISOString() })
      .eq("id", session.data.id);
    return { ok: false, message: dailyLimitReason };
  }
  redirect(sessionPath(courseId));
}

/**
 * Takes the answers to the quick questions, or what the Student said
 * instead, and starts the chapter they shape. Nothing here moves a level.
 */
export async function answerQuickQuestions(
  input: z.input<typeof answerSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(answerSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, sessionId, rating, answers } = parsed.data;
  const supabase = await createClient();

  const session = await supabase
    .from("sessions")
    .select("id, chapter_id")
    .eq("id", sessionId)
    .eq("course_id", courseId)
    .is("finished_at", null)
    .maybeSingle();
  if (session.error) failed("Loading the session", session.error);
  if (!session.data)
    return { ok: false, message: "This session is over. Start a new one." };
  if (session.data.chapter_id)
    redirect(chapterPath(courseId, session.data.chapter_id));

  const tasks = await supabase
    .from("tasks")
    .select("id, choices, correct_choice, task_kcs(kc_id)")
    .eq("session_id", sessionId)
    .eq("kind", "quick");
  if (tasks.error) failed("Loading the quick questions", tasks.error);
  const chosen = new Map(answers.map((a) => [a.taskId, a.choice]));
  const given = tasks.data.map((task) => {
    const choice = chosen.get(task.id) ?? null;
    const count = Array.isArray(task.choices) ? task.choices.length : 0;
    return { task, choice: choice !== null && choice < count ? choice : null };
  });

  const kcs = await loadChapterKcsInput(supabase, courseId);
  if (!kcs) return { ok: false, message: "The Course has no plan yet." };
  const { next } = quickQuestionKcs(kcs);
  const knowledge = knowledgeFrom({
    rating,
    next,
    answers: given.map(({ task, choice }) => ({
      kcIds: task.task_kcs.map((link) => link.kc_id),
      right: choice !== null && choice === task.correct_choice,
    })),
  });
  // "I can do this" leads to a task, which comes with #627: until then a
  // chapter, as if nothing special were known.
  const kcIds = chapterKcs(
    kcs,
    knowledge.kind === "can-do" ? { kind: "nothing-special" } : knowledge,
  );
  if (kcIds.length === 0)
    return {
      ok: false,
      message: "There is nothing left to learn in the plan.",
    };

  if (rating === null && given.length > 0) {
    const stored = await supabase.from("answers").insert(
      given.map(({ task, choice }) => ({
        course_id: courseId,
        task_id: task.id,
        choice,
      })),
    );
    if (stored.error) failed("Storing the answers", stored.error);
  }
  const chapterId = await startChapter(
    supabase,
    courseId,
    kcIds,
    async (id) => {
      const linked = await supabase
        .from("sessions")
        .update({ chapter_id: id, self_rating: rating })
        .eq("id", sessionId);
      if (linked.error) failed("Linking the chapter", linked.error);
    },
  );
  redirect(chapterPath(courseId, chapterId));
}
