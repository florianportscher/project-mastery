import "server-only";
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
    outline: outline ? outlineSchema.parse(JSON.parse(outline)) : null,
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
