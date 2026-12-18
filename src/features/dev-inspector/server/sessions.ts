import "server-only";
import { z } from "zod";
import { getCourseCalls } from "@/features/dev-inspector/server/calls";
import {
  callsOfSession,
  sessionCallTotals,
} from "@/features/dev-inspector/domain/session-calls";
import {
  sessionEvents,
  type SessionData,
  type SessionEvent,
} from "@/features/dev-inspector/domain/session-events";
import type {
  DevCalls,
  DevSessionHeader,
  DevSessionRow,
} from "@/features/dev-inspector/types";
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

/** One session's header and rows; null for an unknown id. */
export async function getSessionTimeline(
  courseId: string,
  sessionId: string,
): Promise<{
  header: DevSessionHeader;
  events: SessionEvent[];
  calls: DevCalls;
} | null> {
  if (!z.uuid().safeParse(sessionId).success) return null;
  const supabase = await createClient();
  const { data: session, error } = await supabase
    .from("sessions")
    .select(
      "id, chapter_id, started_at, finished_at, rating, rating_note, self_rating, question",
    )
    .eq("course_id", courseId)
    .eq("id", sessionId)
    .maybeSingle();
  if (error) failed("Reading the session", error);
  if (!session) return null;
  const [chapter, chapterKcs, tasks, taskKcs, kcs, calls] = await Promise.all([
    session.chapter_id
      ? supabase
          .from("chapters")
          .select(
            "id, status, version, text, previous_text, question, reply, created_at, updated_at",
          )
          .eq("id", session.chapter_id)
          .maybeSingle()
      : { data: null, error: null },
    session.chapter_id
      ? supabase
          .from("chapter_kcs")
          .select("kc_id")
          .eq("chapter_id", session.chapter_id)
          .order("position")
      : { data: [], error: null },
    supabase
      .from("tasks")
      .select(
        "id, kind, earlier, statement, choices, correct_choice, steps, solution, final_answers, unsure, created_at",
      )
      .eq("session_id", sessionId)
      .order("created_at")
      .order("id"),
    supabase
      .from("task_kcs")
      .select("task_id, kc_id")
      .eq("course_id", courseId),
    supabase.from("kcs").select("id, name").eq("course_id", courseId),
    getCourseCalls(courseId),
  ]);
  for (const [what, r] of [
    ["chapter", chapter],
    ["chapter KCs", chapterKcs],
    ["tasks", tasks],
    ["task KCs", taskKcs],
    ["KCs", kcs],
  ] as const) {
    if (r.error) failed(`Reading the session's ${what}`, r.error);
  }
  const taskIds = tasks.data!.map((t) => t.id);
  const [answers, results] = await Promise.all([
    supabase
      .from("answers")
      .select(
        "id, task_id, choice, text, read, help, judgement, correction, corrected_judgement, created_at",
      )
      .in("task_id", taskIds)
      .order("created_at")
      .order("id"),
    supabase
      .from("results")
      .select("id, answer_id, kc_id, verdict, disputed, mistake, created_at")
      .eq("course_id", courseId)
      .order("created_at")
      .order("id"),
  ]);
  if (answers.error) failed("Reading the session's answers", answers.error);
  if (results.error) failed("Reading the session's results", results.error);
  const answerIds = new Set(answers.data.map((a) => a.id));
  const data: SessionData = {
    session: {
      id: session.id,
      startedAt: session.started_at,
      finishedAt: session.finished_at,
      rating: session.rating,
      ratingNote: session.rating_note,
      selfRating: session.self_rating,
      question: session.question,
    },
    chapter: chapter.data && {
      id: chapter.data.id,
      status: chapter.data.status,
      version: chapter.data.version,
      text: chapter.data.text,
      previousText: chapter.data.previous_text,
      question: chapter.data.question,
      reply: chapter.data.reply,
      createdAt: chapter.data.created_at,
      updatedAt: chapter.data.updated_at,
      kcIds: chapterKcs.data!.map((k) => k.kc_id),
    },
    tasks: tasks.data!.map((t) => ({
      id: t.id,
      kind: t.kind,
      earlier: t.earlier,
      statement: t.statement,
      choices: Array.isArray(t.choices) ? t.choices.map(String) : null,
      correctChoice: t.correct_choice,
      steps: t.steps,
      solution: t.solution,
      finalAnswers: t.final_answers,
      unsure: t.unsure,
      createdAt: t.created_at,
      kcIds: taskKcs
        .data!.filter((k) => k.task_id === t.id)
        .map((k) => k.kc_id),
    })),
    answers: answers.data.map((a) => ({
      id: a.id,
      taskId: a.task_id,
      choice: a.choice,
      text: a.text,
      read: a.read,
      help: a.help,
      judgement: a.judgement,
      correction: a.correction,
      correctedJudgement: a.corrected_judgement,
      createdAt: a.created_at,
    })),
    results: results.data
      .filter((r) => answerIds.has(r.answer_id))
      .map((r) => ({
        id: r.id,
        answerId: r.answer_id,
        kcId: r.kc_id,
        verdict: r.verdict,
        disputed: r.disputed,
        mistake: r.mistake,
        createdAt: r.created_at,
      })),
    kcNames: new Map(kcs.data!.map((k) => [k.id, k.name])),
  };
  const own = callsOfSession(
    { id: session.id, chapterId: session.chapter_id, taskIds },
    calls.status === "ok" ? calls.calls : [],
  );
  const totals = sessionCallTotals(
    [{ id: session.id, chapterId: session.chapter_id, taskIds }],
    own,
  ).get(session.id)!;
  return {
    header: { ...data.session, totals },
    events: sessionEvents(data, own),
    calls,
  };
}
