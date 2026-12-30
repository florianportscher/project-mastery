import "server-only";
import { createHash } from "node:crypto";
import { parseMapText } from "@/features/tutoring/domain/course-map";
import { outlineSchema } from "@/features/tutoring/domain/outline";
import { planSchema } from "@/features/tutoring/domain/plan";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase, Supabase } from "@/lib/supabase/types";

/** The files of a Course's memory (`course_files`). */
export const OUTLINE_FILE = "outline.json";
export const MAP_FILE = "toc.md";
export const PLAN_FILE = "plan.json";

/** What is known about a Course; null for a file that isn't there yet. */
export async function readCourseFiles(supabase: Supabase, courseId: string) {
  const { data, error } = await supabase
    .from("course_files")
    .select("name, content")
    .eq("course_id", courseId)
    .in("name", [OUTLINE_FILE, MAP_FILE, PLAN_FILE]);
  if (error) failed("Loading the course's files", error);
  const file = (name: string) => data.find((row) => row.name === name)?.content;
  const outline = file(OUTLINE_FILE);
  const map = file(MAP_FILE);
  const plan = file(PLAN_FILE);
  return {
    // One that an earlier version of the app wrote in another form counts as
    // missing, so the Student can prepare the Course again.
    outline: outline
      ? (outlineSchema.safeParse(JSON.parse(outline)).data ?? null)
      : null,
    map: map ? parseMapText(map) : null,
    plan: plan ? planSchema.parse(JSON.parse(plan)) : null,
  };
}

/** Writes a file for the owner, who the caller has checked. */
export async function writeCourseFile(
  admin: AdminSupabase,
  course: { id: string; owner: string },
  name: string,
  content: string,
): Promise<void> {
  const { error } = await admin
    .from("course_files")
    .upsert(
      { course_id: course.id, owner: course.owner, name, content },
      { onConflict: "course_id,name" },
    );
  if (error) failed(`Writing ${name}`, error);
}

/** Answers of preparations, so that a later one asks only for what is new. */
const ANSWERS = "answers/";
/** The ones that make the map, which is stored itself once it is ready. */
const MAP_ANSWERS = `${ANSWERS}map-`;

/**
 * The file for a task's answer to a call that sends exactly these texts. The
 * database function `clear_course_data` knows these names too.
 */
export const answerFile = (task: string, ...sent: string[]) =>
  `${ANSWERS}${task.replaceAll("_", "-")}/${createHash("sha256").update(JSON.stringify(sent)).digest("hex")}.json`;

/** The answer an earlier attempt stored under this name, or undefined. */
export async function readAnswer(
  admin: AdminSupabase,
  course: { id: string; owner: string },
  name: string,
): Promise<unknown> {
  const { data, error } = await admin
    .from("course_files")
    .select("content")
    .eq("course_id", course.id)
    .eq("owner", course.owner)
    .eq("name", name)
    .maybeSingle();
  if (error) failed("Loading an earlier answer", error);
  return data ? JSON.parse(data.content) : undefined;
}

export const deleteAnswers = (
  admin: AdminSupabase,
  course: { id: string; owner: string },
) => deleteStartingWith(admin, course, ANSWERS);

export const deleteMapAnswers = (
  admin: AdminSupabase,
  course: { id: string; owner: string },
) => deleteStartingWith(admin, course, MAP_ANSWERS);

async function deleteStartingWith(
  admin: AdminSupabase,
  course: { id: string; owner: string },
  start: string,
): Promise<void> {
  const { error } = await admin
    .from("course_files")
    .delete()
    .eq("course_id", course.id)
    .eq("owner", course.owner)
    .like("name", `${start}%`);
  if (error) failed("Deleting the earlier answers", error);
}

/**
 * Deletes the plan and the briefing it came from. They name topics by number,
 * and in new topics the same numbers mean others.
 */
export async function deletePlan(
  admin: AdminSupabase,
  course: { id: string; owner: string },
): Promise<void> {
  const [plan, briefing] = await Promise.all([
    admin
      .from("course_files")
      .delete()
      .eq("course_id", course.id)
      .eq("owner", course.owner)
      .eq("name", PLAN_FILE),
    admin
      .from("sessions")
      .delete()
      .eq("course_id", course.id)
      .eq("owner", course.owner)
      .eq("kind", "briefing"),
  ]);
  if (plan.error) failed("Deleting the old plan", plan.error);
  if (briefing.error) failed("Deleting the old briefing", briefing.error);
}
