import "server-only";
import { z } from "zod";
import { sessionPath } from "@/features/session/domain/session-paths";
import { goOn, type SessionStep } from "@/features/session/server/go-on";
import { requireUser } from "@/lib/auth/user";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import { localDay } from "@/lib/time-zone";
import { getTimeZone } from "@/lib/time-zone-server";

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

/**
 * Where the signed-in Student goes on in the Course's open session, on
 * their local day; null when none is open or the id is malformed. It
 * starts preparing what the next steps lack and finishes a session at its
 * end. `readChapter`: they pressed on from the chapter to its tasks.
 */
export async function getSessionStep(
  courseId: string,
  options: { readChapter?: boolean } = {},
): Promise<SessionStep | null> {
  await requireUser(sessionPath(courseId));
  if (!z.uuid().safeParse(courseId).success) return null;
  const today = localDay(new Date(), await getTimeZone());
  return goOn(await createClient(), courseId, today, options);
}

/** The quick questions a session asks now. */
export type SessionQuestions = {
  sessionId: string;
  questions: Array<{ id: string; statement: string; choices: string[] }>;
};

export async function getSessionQuestions(
  sessionId: string,
  taskIds: readonly string[],
): Promise<SessionQuestions> {
  const { data, error } = await (
    await createClient()
  )
    .from("tasks")
    .select("id, statement, choices")
    .eq("session_id", sessionId)
    .eq("kind", "quick")
    .in("id", [...taskIds])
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
