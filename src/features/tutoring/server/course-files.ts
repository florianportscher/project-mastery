import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { parseMapText } from "@/features/tutoring/domain/course-map";
import { CHAPTERS } from "@/features/tutoring/domain/chapter";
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
  const {
    [OUTLINE_FILE]: outline,
    [MAP_FILE]: map,
    [PLAN_FILE]: plan,
  } = await readFiles(supabase, courseId, [OUTLINE_FILE, MAP_FILE, PLAN_FILE]);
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

/**
 * Writes files, given as name and content, for the owner, who the caller has
 * checked. It is one statement: all of them are written or none.
 */
export async function writeCourseFiles(
  admin: AdminSupabase,
  course: { id: string; owner: string },
  files: Record<string, string>,
): Promise<void> {
  const { error } = await admin.from("course_files").upsert(
    Object.entries(files).map(([name, content]) => ({
      course_id: course.id,
      owner: course.owner,
      name,
      content,
    })),
    { onConflict: "course_id,name" },
  );
  if (error) failed(`Writing ${Object.keys(files).join(" and ")}`, error);
}

export const writeCourseFile = (
  admin: AdminSupabase,
  course: { id: string; owner: string },
  name: string,
  content: string,
) => writeCourseFiles(admin, course, { [name]: content });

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

const storedAnswerSchema = z.object({ call: z.string(), output: z.unknown() });

/** An answer and the AI call that gave it. */
type StoredAnswer = { call: string | null; output: unknown };

/** The answer an earlier attempt stored under this name, or undefined. */
export async function readAnswer(
  admin: AdminSupabase,
  course: { id: string; owner: string },
  name: string,
): Promise<StoredAnswer | undefined> {
  const { [name]: content } = await readFiles(admin, course.id, [name]);
  if (content === undefined) return undefined;
  const stored: unknown = JSON.parse(content);
  // Until 30 December 2026 the output was stored alone.
  return (
    storedAnswerSchema.safeParse(stored).data ?? { call: null, output: stored }
  );
}

export const writeAnswer = (
  admin: AdminSupabase,
  course: { id: string; owner: string },
  name: string,
  answer: { call: string; output: unknown },
) => writeCourseFile(admin, course, name, JSON.stringify(answer));

/** The files with these names, as far as they are there. */
export async function readFiles(
  supabase: Supabase,
  courseId: string,
  names: string[],
): Promise<Partial<Record<string, string>>> {
  const { data, error } = await supabase
    .from("course_files")
    .select("name, content")
    .eq("course_id", courseId)
    .in("name", names);
  if (error) failed("Loading the course's files", error);
  return Object.fromEntries(data.map(({ name, content }) => [name, content]));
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
  if (error) failed(`Deleting ${start}`, error);
}

/**
 * Deletes the plan and all that came of it: the sessions, the tasks and the
 * chapters. They name topics by number, and in new topics the same numbers
 * mean others.
 */
export async function deletePlan(
  admin: AdminSupabase,
  course: { id: string; owner: string },
): Promise<void> {
  const deleted = await Promise.all([
    admin
      .from("course_files")
      .delete()
      .eq("course_id", course.id)
      .eq("owner", course.owner)
      .eq("name", PLAN_FILE),
    ...(["sessions", "tasks"] as const).map((table) =>
      admin
        .from(table)
        .delete()
        .eq("course_id", course.id)
        .eq("owner", course.owner),
    ),
  ]);
  for (const { error } of deleted) {
    if (error) failed("Deleting the old plan", error);
  }
  await deleteStartingWith(admin, course, CHAPTERS);
}
