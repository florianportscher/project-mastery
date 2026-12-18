import "server-only";
import { z } from "zod";
import { getCourseCalls } from "@/features/dev-inspector/server/calls";
import {
  callsOfSession,
  callTotals,
} from "@/features/dev-inspector/domain/session-calls";
import type { DevCalls, DevSessionRow } from "@/features/dev-inspector/types";
import { allRows } from "@/lib/supabase/all-rows";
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
      .select("id, chapter_id, started_at, finished_at, rating, question")
      .eq("course_id", courseId)
      .order("started_at", { ascending: false }),
    allRows("Reading the tasks", (from, to) =>
      supabase
        .from("tasks")
        .select("id, session_id, kind")
        .eq("course_id", courseId)
        .not("session_id", "is", null)
        .order("id")
        .range(from, to),
    ),
    allRows("Reading the answers", (from, to) =>
      supabase
        .from("answers")
        .select("id, task_id")
        .eq("course_id", courseId)
        .order("id")
        .range(from, to),
    ),
    getCourseCalls(courseId),
  ]);
  if (sessions.error) failed("Reading the sessions", sessions.error);
  const taskIds = Map.groupBy(tasks, (t) => t.session_id!);
  const answered = Map.groupBy(answers, (a) => a.task_id);
  const courseCalls = calls.status === "ok" ? calls.calls : [];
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
        totals: callTotals(
          callsOfSession(
            {
              id: s.id,
              chapterId: s.chapter_id,
              taskIds: own.map((t) => t.id),
              startedAt: s.started_at,
              finishedAt: s.finished_at,
              own: s.question !== null || own.some((t) => t.kind === "own"),
            },
            courseCalls,
          ),
        ),
      };
    }),
  };
}
