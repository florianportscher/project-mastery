import "server-only";
import { FatalError, RetryableError } from "workflow";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/** Who tasks are prepared for, and how a preparing step makes its calls. */

export type Session = {
  id: string;
  owner: string;
  course_id: string;
  started_on: string;
};

export async function loadSession(
  supabase: AdminSupabase,
  sessionId: string,
): Promise<Session> {
  const { data, error } = await supabase
    .from("sessions")
    .select("id, owner, course_id, started_on")
    .eq("id", sessionId)
    .single();
  if (error) failed("Loading the session", error);
  return data;
}

/** Who tasks are prepared for: a session, or a Mock exam (#630). */
export type Holder = { sessionId: string } | { examRunId: string };

type HolderRow = {
  owner: string;
  courseId: string;
  metadata: Record<string, string>;
  /** The exam of a Mock exam, which its preparation may read while unseen. */
  mockExamId?: string;
};

export async function loadHolder(
  supabase: AdminSupabase,
  holder: Holder,
): Promise<HolderRow> {
  if ("sessionId" in holder) {
    const session = await loadSession(supabase, holder.sessionId);
    return {
      owner: session.owner,
      courseId: session.course_id,
      metadata: { courseId: session.course_id, sessionId: session.id },
    };
  }
  const { data, error } = await supabase
    .from("exam_runs")
    .select("id, owner, course_id, exam_id")
    .eq("id", holder.examRunId)
    .maybeSingle();
  if (error) failed("Loading the Mock exam", error);
  // The Student dropped the run for another: its preparation ends.
  if (!data) throw new FatalError("The Mock exam was dropped.");
  return {
    owner: data.owner,
    courseId: data.course_id,
    metadata: { courseId: data.course_id, examRunId: data.id },
    mockExamId: data.exam_id,
  };
}

export const callScope = (holder: HolderRow, traceName: string) => ({
  studentId: holder.owner,
  task: "tutoring" as const,
  traceName,
  metadata: holder.metadata,
});

/**
 * A call's answer; null when it failed, timed out, gave no valid answer
 * or met the Daily limit. The rate limit's retry is the step's.
 */
export async function call<T>(name: string, run: () => Promise<T | null>) {
  try {
    return await run();
  } catch (error) {
    if (RetryableError.is(error)) throw error;
    console.warn(
      `The ${name} call failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  }
}
