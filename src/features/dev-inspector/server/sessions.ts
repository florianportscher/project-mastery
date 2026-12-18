import "server-only";
import { z } from "zod";
import { getCourseCalls } from "@/features/dev-inspector/server/calls";
import { sessionCallTotals } from "@/features/dev-inspector/domain/session-calls";
import type { DevCalls, DevSessionRow } from "@/features/dev-inspector/types";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";

/**
 * The signed-in developer's Courses, by name. Callers check access with
 * `requireDeveloper` first.
 */
export async function getDeveloperCourses(): Promise<
  Array<{ id: string; name: string }>
> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .select("id, name")
    .order("name");
  if (error) failed("Reading the Courses", error);
  return data;
}

/** A Course's name; null for an unknown or another Student's Course. */
export async function getCourseName(courseId: string): Promise<string | null> {
  if (!z.uuid().safeParse(courseId).success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .select("name")
    .eq("id", courseId)
    .maybeSingle();
  if (error) failed("Reading the Course", error);
  return data?.name ?? null;
}

/**
 * The Course's sessions, newest first, with their task and answer counts and
 * their traced calls and cost. `calls` says why there are no call figures.
 */
export async function getSessionList(
  courseId: string,
): Promise<{ sessions: DevSessionRow[]; calls: DevCalls }> {
  const supabase = await createClient();
  const [sessions, tasks, answers, calls] = await Promise.all([
    supabase
      .from("sessions")
      .select("id, chapter_id, started_at, finished_at, rating")
      .eq("course_id", courseId)
      .order("started_at", { ascending: false }),
    supabase
      .from("tasks")
      .select("id, session_id")
      .eq("course_id", courseId)
      .not("session_id", "is", null),
    supabase.from("answers").select("task_id").eq("course_id", courseId),
    getCourseCalls(courseId),
  ]);
  if (sessions.error) failed("Reading the sessions", sessions.error);
  if (tasks.error) failed("Reading the tasks", tasks.error);
  if (answers.error) failed("Reading the answers", answers.error);
  const taskIds = Map.groupBy(tasks.data, (t) => t.session_id!);
  const answered = Map.groupBy(answers.data, (a) => a.task_id);
  const totals = sessionCallTotals(
    sessions.data.map((s) => ({
      id: s.id,
      chapterId: s.chapter_id,
      taskIds: (taskIds.get(s.id) ?? []).map((t) => t.id),
    })),
    calls.status === "ok" ? calls.calls : [],
  );
  return {
    calls,
    sessions: sessions.data.map((s) => {
      const own = taskIds.get(s.id) ?? [];
      return {
        id: s.id,
        startedAt: s.started_at,
        finishedAt: s.finished_at,
        rating: s.rating,
        tasks: own.length,
        answers: own.reduce((n, t) => n + (answered.get(t.id)?.length ?? 0), 0),
        totals: totals.get(s.id)!,
      };
    }),
  };
}
