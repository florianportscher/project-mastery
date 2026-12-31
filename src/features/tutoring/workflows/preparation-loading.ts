import "server-only";
import type { SourceDocument } from "@/features/tutoring/domain/course-map";
import { passagesOf, type Passage } from "@/features/tutoring/domain/passages";
import { loadChunks } from "@/features/tutoring/server/passages";
import type { Course } from "@/features/tutoring/workflows/ask-preparation";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/**
 * What the steps of a preparation load and share. They run on the admin
 * client, since no Student is signed in, so each starts with `openCourse`,
 * which finds the owner every query is scoped to and stops work that is no
 * longer the Course's.
 */

export type Preparation = {
  courseId: string;
  /** Null for the work on one Material before the preparation starts. */
  attempt: number | null;
};

/** The Course, if this work still counts; notes what it does now. */
export async function openCourse(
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
    // One that runs looks at every new Material itself.
    return course.data && preparation.data?.status !== "running"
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

export const loadDocument = async (
  admin: AdminSupabase,
  { id, owner }: Course,
  document: SourceDocument,
): Promise<Passage[]> =>
  passagesOf(
    [document],
    await loadChunks(admin, id, { owner, materialId: document.materialId }),
  );

/** The Course's Materials, with what each is a new version of. */
export async function loadMaterials(
  admin: AdminSupabase,
  { id, owner }: Course,
) {
  const { data, error } = await admin
    .from("materials")
    .select("id, name, parse_status, replaces_id")
    .eq("course_id", id)
    .eq("owner", owner);
  if (error) failed("Loading the Materials", error);
  return data.map((row) => ({
    id: row.id,
    name: row.name,
    replaces: row.replaces_id,
    isRead: row.parse_status === "parsed",
  }));
}

/** The ids of the topics that the Student has begun or asked about. */
export async function loadBegun(
  admin: AdminSupabase,
  { id, owner }: Course,
): Promise<Set<string>> {
  const { data, error } = await admin
    .from("sessions")
    .select("topic")
    .eq("course_id", id)
    .eq("owner", owner)
    .in("kind", ["topic", "question"]);
  if (error) failed("Loading the topics begun", error);
  return new Set(data.flatMap(({ topic }) => topic ?? []));
}
