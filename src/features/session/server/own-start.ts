import "server-only";
import { askChapter, startChapter } from "@/features/chapters/server";
import { closeSession } from "@/features/session/server/go-on";
import { loadOpenSessionRow } from "@/features/session/server/session-facts";
import { MATERIALS_BUCKET } from "@/lib/supabase/buckets";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/**
 * A session that starts with the Student's own question or exercise (#628),
 * on their session client.
 */

/**
 * A chapter about the Student's own question and the KCs `own-start` named.
 * If they all have a chapter, the first one opens and `ask` gets the
 * question there. Otherwise the open session is finished, its KCs and
 * dates staying in the plan, and a new one starts with a chapter about the
 * KCs without one, written for the question. Null without any KC.
 */
export async function chapterAbout(
  supabase: Supabase,
  request: {
    courseId: string;
    today: string;
    question: string;
    kcIds: string[];
  },
): Promise<{ chapterId: string; asked: boolean } | null> {
  const { courseId, today, question, kcIds } = request;
  if (kcIds.length === 0) return null;
  const taught = await supabase
    .from("chapter_kcs")
    .select("kc_id, chapter_id")
    .eq("course_id", courseId)
    .in("kc_id", kcIds);
  if (taught.error) failed("Loading the taught KCs", taught.error);
  const chapterOf = new Map(taught.data.map((r) => [r.kc_id, r.chapter_id]));
  const untaught = kcIds.filter((id) => !chapterOf.has(id));
  if (untaught.length === 0) {
    const chapterId = chapterOf.get(kcIds[0]!)!;
    await askChapter(supabase, chapterId, { question, passage: null });
    return { chapterId, asked: true };
  }

  const open = await loadOpenSessionRow(supabase, courseId);
  if (open) await closeSession(supabase, open.id);
  const session = await supabase
    .from("sessions")
    .insert({ course_id: courseId, started_on: today, question })
    .select("id")
    .single();
  if (session.error) failed("Starting the session", session.error);
  const chapterId = await startChapter(
    supabase,
    courseId,
    untaught,
    async (id) => {
      const linked = await supabase
        .from("sessions")
        .update({ chapter_id: id })
        .eq("id", session.data.id);
      if (linked.error) failed("Linking the chapter", linked.error);
    },
  );
  return { chapterId, asked: false };
}

/**
 * Stores the exercise `own-start` read from the Student's photo as a task
 * of kind `own` in the open session, or in a new one, and deletes the
 * photos. Its steps and solution are prepared with the session. Returns
 * the task's id.
 */
export async function ownExercise(
  supabase: Supabase,
  request: {
    studentId: string;
    courseId: string;
    today: string;
    statement: string;
    kcIds: string[];
    photos: string[];
  },
): Promise<string> {
  const { studentId, courseId, today } = request;
  const removed = await supabase.storage
    .from(MATERIALS_BUCKET)
    .remove(request.photos);
  if (removed.error)
    console.error("Deleting the exercise's photos failed:", removed.error);

  let sessionId = (await loadOpenSessionRow(supabase, courseId))?.id;
  if (!sessionId) {
    const session = await supabase
      .from("sessions")
      .insert({ course_id: courseId, started_on: today })
      .select("id")
      .single();
    if (session.error) failed("Starting the session", session.error);
    sessionId = session.data.id;
  }
  const owned = { owner: studentId, course_id: courseId };
  const task = await supabase
    .from("tasks")
    .insert({
      ...owned,
      session_id: sessionId,
      kind: "own",
      statement: request.statement,
    })
    .select("id")
    .single();
  if (task.error) failed("Storing the exercise", task.error);
  if (request.kcIds.length > 0) {
    const links = await supabase.from("task_kcs").insert(
      request.kcIds.map((kcId) => ({
        ...owned,
        task_id: task.data.id,
        kc_id: kcId,
      })),
    );
    if (links.error) failed("Storing the exercise's KCs", links.error);
  }
  return task.data.id;
}
