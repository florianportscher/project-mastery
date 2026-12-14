import "server-only";
import { z } from "zod";
import { levelLine, stateOf, type KcState } from "@/features/plan";
import { loadKcStates, loadPlanInput } from "@/features/plan/server";
import {
  taskProgress,
  type TaskProgress,
} from "@/features/session/domain/next-step";
import { sessionPath } from "@/features/session/domain/session-paths";
import { goOn, type SessionStep } from "@/features/session/server/go-on";
import {
  loadOpenSessionRow,
  loadSessionFacts,
} from "@/features/session/server/session-facts";
import { requireUser } from "@/lib/auth/user";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import { localDay } from "@/lib/time-zone";
import { getTimeZone } from "@/lib/time-zone-server";

/**
 * The open session of a Course. `begun`: the Student has a chapter or has
 * answered something in it; a session that only has its questions and tasks
 * prepared ahead is not begun, and the plan page says Start for it.
 */
export type OpenSession = { id: string; begun: boolean };

export async function getOpenSession(
  courseId: string,
): Promise<OpenSession | null> {
  await requireUser(sessionPath(courseId));
  if (!z.uuid().safeParse(courseId).success) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sessions")
    .select("id, chapter_id, tasks(answers(id))")
    .eq("course_id", courseId)
    .is("finished_at", null)
    .maybeSingle();
  if (error) failed("Loading the open session", error);
  return (
    data && {
      id: data.id,
      begun:
        data.chapter_id !== null ||
        data.tasks.some((task) => task.answers.length > 0),
    }
  );
}

/**
 * The session a chapter or a task belongs to, for Send to developer; null
 * when it belongs to none.
 */
export async function sessionOf(
  courseId: string,
  of: { chapterId: string } | { taskId: string },
): Promise<string | null> {
  const supabase = await createClient();
  if ("chapterId" in of) {
    const { data, error } = await supabase
      .from("sessions")
      .select("id")
      .eq("course_id", courseId)
      .eq("chapter_id", of.chapterId)
      .maybeSingle();
    if (error) failed("Loading the chapter's session", error);
    return data?.id ?? null;
  }
  const { data, error } = await supabase
    .from("tasks")
    .select("session_id")
    .eq("course_id", courseId)
    .eq("id", of.taskId)
    .maybeSingle();
  if (error) failed("Loading the task's session", error);
  return data?.session_id ?? null;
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

/** What a finished session's closing page shows. */
export type SessionEnd = {
  /** This session's ideas by their last verdict, each with when it comes back. */
  alone: SessionEndKc[];
  withHelp: SessionEndKc[];
  wrong: SessionEndKc[];
  /** What the Student rated, if they did. */
  rating: { value: number; note: string | null } | null;
};

type SessionEndKc = { kcId: string; name: string; line: string };

export async function getSessionEnd(
  courseId: string,
  sessionId: string,
): Promise<SessionEnd | null> {
  await requireUser(sessionPath(courseId));
  if (!z.uuid().safeParse(courseId).success) return null;
  const supabase = await createClient();
  const [session, results] = await Promise.all([
    supabase
      .from("sessions")
      .select("rating, rating_note")
      .eq("id", sessionId)
      .eq("course_id", courseId)
      .maybeSingle(),
    supabase
      .from("results")
      .select(
        "kc_id, verdict, created_at, answers!inner(tasks!inner(session_id))",
      )
      .eq("answers.tasks.session_id", sessionId)
      .eq("disputed", false)
      .order("created_at"),
  ]);
  if (session.error) failed("Loading the session", session.error);
  if (results.error) failed("Loading the session's verdicts", results.error);
  if (!session.data) return null;
  const { input, examDate } = await loadPlanInput(supabase, courseId);
  const states = await loadKcStates(supabase, courseId, examDate);
  const today = localDay(new Date(), await getTimeZone());
  // The last verdict of each KC in this session.
  const last = new Map(results.data.map((row) => [row.kc_id, row.verdict]));
  const group = (verdicts: string[], line: (state: KcState) => string) =>
    input.kcs.flatMap((kc) => {
      const verdict = last.get(kc.id);
      return verdict !== undefined && verdicts.includes(verdict)
        ? [{ kcId: kc.id, name: kc.name, line: line(stateOf(states, kc.id)) }]
        : [];
    });
  return {
    alone: group(["right", "slip"], (state) => levelLine(state, today)),
    withHelp: group(
      ["with_help"],
      () => "Comes back as a short question in your next session",
    ),
    wrong: group(["wrong"], () => "Comes back in your next session"),
    rating:
      session.data.rating === null
        ? null
        : { value: session.data.rating, note: session.data.rating_note },
  };
}

/** Whether the Student answered a task, other than a quick question, in the session. */
export async function hasAnsweredTask(sessionId: string): Promise<boolean> {
  const { data, error } = await (
    await createClient()
  )
    .from("tasks")
    .select("id, answers!inner(id)")
    .eq("session_id", sessionId)
    .neq("kind", "quick")
    .limit(1);
  if (error) failed("Loading the answers of the session", error);
  return data.length > 0;
}

/**
 * Where a task stands in the Course's open session, for "Task 2 of 4" and
 * the button after it; null for a task outside it. Reads only: it prepares
 * nothing and finishes nothing.
 */
export async function getTaskProgress(
  courseId: string,
  taskId: string,
): Promise<TaskProgress | null> {
  await requireUser(sessionPath(courseId));
  if (!z.uuid().safeParse(courseId).success) return null;
  const supabase = await createClient();
  const open = await loadOpenSessionRow(supabase, courseId);
  if (!open) return null;
  const today = localDay(new Date(), await getTimeZone());
  return taskProgress(await loadSessionFacts(supabase, open, today), taskId);
}

/** How far the Course's preparation is, while it runs; else null. */
export async function getPreparationStage(
  courseId: string,
): Promise<"writing" | "checking" | null> {
  const { data, error } = await (
    await createClient()
  )
    .from("session_preparations")
    .select("status, stage")
    .eq("course_id", courseId)
    .maybeSingle();
  if (error) failed("Loading the preparation's stage", error);
  return data?.status === "preparing" &&
    (data.stage === "writing" || data.stage === "checking")
    ? data.stage
    : null;
}
