import "server-only";
import { openDocuments, passagesOf } from "@/features/tutoring/domain/passages";
import { readCourseFiles } from "@/features/tutoring/server/course-files";
import type { Turn } from "@/features/tutoring/workflows/turn-steps";
import { allRows } from "@/lib/supabase/all-rows";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/**
 * What the steps of `topic-steps.ts` load and share. Every query is scoped to
 * the owner of the session.
 */

export type TopicSession = {
  id: string;
  owner: string;
  courseId: string;
  topic: string;
  step: string;
};

export type Values = {
  step?: "chapter" | "solved";
  working?: boolean;
  progress?: string | null;
  failure?: string | null;
};

/** The session, if it still waits for this turn; notes what it does now. */
export async function loadTopic(
  admin: AdminSupabase,
  { sessionId, turn }: Turn,
  values: Values = {},
): Promise<TopicSession | null> {
  const { data, error } = await admin
    .from("sessions")
    .update({ ...values, heartbeat_at: new Date().toISOString() })
    .eq("id", sessionId)
    .eq("turn", turn)
    .eq("working", true)
    .select("id, owner, course_id, topic, step")
    .maybeSingle();
  if (error) failed("Loading the topic's session", error);
  if (!data?.topic || !data.step) return null;
  return {
    id: data.id,
    owner: data.owner,
    courseId: data.course_id,
    topic: data.topic,
    step: data.step,
  };
}

/** The end of the turn's work. */
export const done: Values = { working: false, progress: null, failure: null };

export const eventOf = ({ id, owner, courseId }: TopicSession) => ({
  studentId: owner,
  courseId,
  run: { kind: "topic" as const, id },
});

export const courseOf = ({ courseId, owner }: TopicSession) => ({
  id: courseId,
  owner,
});

export async function loadCourse(admin: AdminSupabase, session: TopicSession) {
  const { courseId, owner } = session;
  const [{ outline, map, plan }, chunks] = await Promise.all([
    readCourseFiles(admin, courseId),
    allRows("Loading the chunks", (from, to) =>
      admin
        .from("chunks")
        .select("material_id, page_from, page_to, heading, label, markdown")
        .eq("course_id", courseId)
        .eq("owner", owner)
        .order("material_id")
        .order("position")
        .range(from, to),
    ),
  ]);
  const topic = map?.topics.find(({ id }) => id === session.topic);
  if (!outline || !map || !plan || !topic) return null;
  // What the Student keeps for the end is in nothing that a call is sent.
  const documents = openDocuments(outline, plan.lockedMaterialIds);
  return {
    outline,
    map,
    plan,
    topic,
    documents,
    passages: passagesOf(documents, chunks),
  };
}

/**
 * The task given last. One made from a Material that the Student keeps for the
 * end since then counts as none.
 */
export const lastTask = async (
  admin: AdminSupabase,
  session: TopicSession,
  locked: readonly string[],
) => {
  const { data, error } = await admin
    .from("tasks")
    .select(
      "id, text, solution, answer, verdict, mistake, material_ids, figures",
    )
    .eq("course_id", session.courseId)
    .eq("owner", session.owner)
    .eq("topic", session.topic)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) failed("Loading the task", error);
  return data?.material_ids.some((id) => locked.includes(id)) ? null : data;
};
