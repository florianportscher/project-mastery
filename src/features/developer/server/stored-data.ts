import "server-only";
import { getCourseList } from "@/features/courses/server";
import type { CourseData } from "@/features/developer/types";
import { allRows } from "@/lib/supabase/all-rows";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";

/** The signed-in developer's Courses with what the app stored for each. */
export async function getStoredData(): Promise<CourseData[]> {
  const supabase = await createClient();
  const [courses, files, preparations, sessions, materials] = await Promise.all(
    [
      getCourseList(),
      allRows("Loading the course files", (from, to) =>
        supabase
          .from("course_files")
          .select("course_id, name")
          .order("course_id")
          .order("name")
          .range(from, to),
      ),
      supabase
        .from("preparations")
        .select("course_id")
        .neq("status", "cleared"),
      supabase.from("sessions").select("course_id, kind"),
      supabase
        .from("materials")
        .select("course_id")
        .neq("parse_status", "not_parsed"),
    ],
  );
  for (const { error } of [preparations, sessions, materials]) {
    if (error) failed("Loading what is stored", error);
  }
  return courses.map(({ id, name }) => {
    const isIts = (row: { course_id: string }) => row.course_id === id;
    return {
      id,
      name,
      stored: {
        files: files.filter(isIts).map((file) => file.name),
        prepared: (preparations.data ?? []).some(isIts),
        briefed: (sessions.data ?? []).some(
          (row) => isIts(row) && row.kind === "briefing",
        ),
        learned: (sessions.data ?? []).some(
          (row) => isIts(row) && row.kind !== "briefing",
        ),
        read: (materials.data ?? []).some(isIts),
      },
    };
  });
}
