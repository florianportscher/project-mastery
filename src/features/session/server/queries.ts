import "server-only";
import { z } from "zod";
import { sessionPath } from "@/features/session/domain/session-paths";
import { requireUser } from "@/lib/auth/user";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";

/** The open session of a Course: its chapter once it has one. */
export type OpenSession = { id: string; chapterId: string | null };

export async function getOpenSession(
  courseId: string,
): Promise<OpenSession | null> {
  await requireUser(sessionPath(courseId));
  if (!z.uuid().safeParse(courseId).success) return null;
  const { data, error } = await (
    await createClient()
  )
    .from("sessions")
    .select("id, chapter_id")
    .eq("course_id", courseId)
    .is("finished_at", null)
    .maybeSingle();
  if (error) failed("Loading the open session", error);
  return data && { id: data.id, chapterId: data.chapter_id };
}

/** A session still without a chapter, with the quick questions it asks. */
export type SessionQuestions = {
  sessionId: string;
  questions: Array<{ id: string; statement: string; choices: string[] }>;
};

/** The quick questions of the Course's open session; null when it has none. */
export async function getSessionQuestions(
  courseId: string,
  sessionId: string,
): Promise<SessionQuestions> {
  const { data, error } = await (
    await createClient()
  )
    .from("tasks")
    .select("id, statement, choices")
    .eq("session_id", sessionId)
    .eq("kind", "quick")
    .order("created_at");
  if (error) failed("Loading the quick questions", error);
  return {
    sessionId,
    questions: data.map((task) => ({
      id: task.id,
      statement: task.statement,
      choices: z.array(z.string()).parse(task.choices),
    })),
  };
}
