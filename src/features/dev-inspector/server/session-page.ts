import "server-only";
import { z } from "zod";
import {
  readCall,
  unreadCall,
  type CallReading,
} from "@/features/dev-inspector/domain/call-reading";
import { levelChanges } from "@/features/dev-inspector/domain/level-replay";
import {
  callsOfSession,
  callTotals,
} from "@/features/dev-inspector/domain/session-calls";
import type { SessionData } from "@/features/dev-inspector/domain/session-data";
import { sessionFlags } from "@/features/dev-inspector/domain/session-flags";
import {
  sessionNow,
  type SessionNow,
} from "@/features/dev-inspector/domain/session-now";
import {
  sessionStory,
  type StoryPhase,
} from "@/features/dev-inspector/domain/session-story";
import {
  feedbackLinesSchema,
  finalAnswersSchema,
  helpGivenSchema,
  taskStepsSchema,
} from "@/features/dev-inspector/schemas";
import {
  getCourseCalls,
  toDevCall,
} from "@/features/dev-inspector/server/calls";
import type {
  DevCall,
  DevCalls,
  DevSessionHeader,
} from "@/features/dev-inspector/types";
import type { Verdict } from "@/features/plan";
import { loadSessionFacts, nextStep } from "@/features/session/server";
import { allRows } from "@/lib/supabase/all-rows";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import type { Supabase } from "@/lib/supabase/types";
import { localDay } from "@/lib/time-zone";
import { getTimeZone } from "@/lib/time-zone-server";
import { getTracedCalls } from "@/lib/tracing/observations";

/** One session told in phases, with its calls read; null for an unknown id. */
export async function getSessionStory(
  courseId: string,
  sessionId: string,
): Promise<{
  header: DevSessionHeader;
  phases: StoryPhase[];
  calls: DevCalls;
  /** Why the calls show no input and output; null when they do. */
  unread: string | null;
} | null> {
  if (!z.uuid().safeParse(sessionId).success) return null;
  const supabase = await createClient();
  const { data: session, error } = await supabase
    .from("sessions")
    .select(
      "id, owner, course_id, chapter_id, started_at, started_on, finished_at, rating, rating_note, self_rating, question, chapter_read_on",
    )
    .eq("course_id", courseId)
    .eq("id", sessionId)
    .maybeSingle();
  if (error) failed("Reading the session", error);
  if (!session) return null;
  const [data, calls] = await Promise.all([
    loadSessionData(supabase, session),
    getCourseCalls(courseId),
  ]);
  const own = callsOfSession(
    {
      id: session.id,
      chapterId: session.chapter_id,
      taskIds: data.tasks.map((t) => t.id),
      startedAt: session.started_at,
      finishedAt: session.finished_at,
      own:
        session.question !== null || data.tasks.some((t) => t.kind === "own"),
    },
    calls.status === "ok" ? calls.calls : [],
  );
  const [{ readings, unread }, now] = await Promise.all([
    readCalls(own),
    session.finished_at
      ? null
      : getTimeZone().then(async (timeZone): Promise<SessionNow> => {
          const facts = await loadSessionFacts(
            supabase,
            session,
            localDay(new Date(), timeZone),
          );
          return sessionNow(facts, nextStep(facts));
        }),
  ]);
  return {
    header: {
      id: session.id,
      startedAt: session.started_at,
      finishedAt: session.finished_at,
      rating: session.rating,
      totals: callTotals(own),
      now,
      flags: sessionFlags(data, readings),
    },
    phases: sessionStory(data, readings),
    calls,
    unread,
  };
}

/** The calls with their inputs and outputs; their figures alone if Langfuse fails. */
async function readCalls(
  calls: readonly DevCall[],
): Promise<{ readings: CallReading[]; unread: string | null }> {
  try {
    const details = new Map(
      (await getTracedCalls(calls.map((c) => c.id))).map((c) => [c.id, c]),
    );
    return {
      readings: calls.map((call) => {
        const detail = details.get(call.id);
        return detail
          ? readCall({
              ...toDevCall(detail),
              input: detail.input,
              output: detail.output,
            })
          : unreadCall(call);
      }),
      unread: null,
    };
  } catch (error) {
    console.error("Reading the session's calls from Langfuse failed:", error);
    return { readings: calls.map(unreadCall), unread: String(error) };
  }
}

/** The session's stored rows, with how each result moved its KC. */
async function loadSessionData(
  supabase: Supabase,
  session: {
    id: string;
    course_id: string;
    chapter_id: string | null;
    started_at: string;
    finished_at: string | null;
    self_rating: string | null;
    rating: number | null;
    rating_note: string | null;
    question: string | null;
  },
): Promise<SessionData> {
  const courseId = session.course_id;
  const [chapter, chapterKcs, tasks, taskKcs, kcs, results, brief] =
    await Promise.all([
      session.chapter_id
        ? supabase
            .from("chapters")
            .select(
              "id, status, version, text, question, reply, created_at, updated_at",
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
        .eq("session_id", session.id)
        .order("created_at")
        .order("id"),
      allRows("Reading the task KCs", (from, to) =>
        supabase
          .from("task_kcs")
          .select("task_id, kc_id")
          .eq("course_id", courseId)
          .order("task_id")
          .order("kc_id")
          .range(from, to),
      ),
      allRows("Reading the KCs", (from, to) =>
        supabase
          .from("kcs")
          .select("id, name")
          .eq("course_id", courseId)
          .order("id")
          .range(from, to),
      ),
      allRows("Reading the results", (from, to) =>
        supabase
          .from("results")
          .select(
            "id, answer_id, kc_id, verdict, day, disputed, mistake, created_at",
          )
          .eq("course_id", courseId)
          .order("created_at")
          .order("id")
          .range(from, to),
      ),
      supabase
        .from("briefs")
        .select("exam_date")
        .eq("course_id", courseId)
        .maybeSingle(),
    ]);
  if (chapter.error) failed("Reading the session's chapter", chapter.error);
  if (chapterKcs.error) failed("Reading the chapter's KCs", chapterKcs.error);
  if (tasks.error) failed("Reading the session's tasks", tasks.error);
  if (brief.error) failed("Reading the Brief", brief.error);
  const answers = await supabase
    .from("answers")
    .select(
      "id, task_id, choice, text, read, help, judgement, correction, corrected_judgement, created_at",
    )
    .in(
      "task_id",
      tasks.data.map((t) => t.id),
    )
    .order("created_at")
    .order("id");
  if (answers.error) failed("Reading the session's answers", answers.error);
  const answerIds = new Set(answers.data.map((a) => a.id));
  const ownResults = results.filter((r) => answerIds.has(r.answer_id));
  const changes = levelChanges(
    results.map((r) => ({
      id: r.id,
      kcId: r.kc_id,
      verdict: r.verdict as Verdict,
      day: r.day,
      disputed: r.disputed,
    })),
    new Set(ownResults.filter((r) => !r.disputed).map((r) => r.id)),
    brief.data?.exam_date ?? null,
  );
  return {
    session: {
      id: session.id,
      startedAt: session.started_at,
      finishedAt: session.finished_at,
      selfRating: session.self_rating,
      rating: session.rating,
      ratingNote: session.rating_note,
      question: session.question,
    },
    chapter: chapter.data && {
      id: chapter.data.id,
      status: chapter.data.status,
      version: chapter.data.version,
      text: chapter.data.text,
      question: chapter.data.question,
      reply: chapter.data.reply,
      createdAt: chapter.data.created_at,
      updatedAt: chapter.data.updated_at,
      kcIds: chapterKcs.data.map((k) => k.kc_id),
    },
    tasks: tasks.data.map((t) => ({
      id: t.id,
      kind: t.kind,
      earlier: t.earlier,
      statement: t.statement,
      choices: Array.isArray(t.choices) ? t.choices.map(String) : null,
      correctChoice: t.correct_choice,
      steps: taskStepsSchema.parse(t.steps),
      solution: t.solution,
      finalAnswers: finalAnswersSchema.parse(t.final_answers),
      unsure: t.unsure,
      createdAt: t.created_at,
      kcIds: taskKcs.filter((k) => k.task_id === t.id).map((k) => k.kc_id),
    })),
    answers: answers.data.map((a) => ({
      id: a.id,
      taskId: a.task_id,
      choice: a.choice,
      text: a.text,
      read: a.read,
      help: helpGivenSchema.parse(a.help),
      judgement: feedbackLinesSchema.parse(a.judgement),
      correction: a.correction,
      correctedJudgement: feedbackLinesSchema.parse(a.corrected_judgement),
      createdAt: a.created_at,
    })),
    results: ownResults.map((r) => ({
      id: r.id,
      answerId: r.answer_id,
      kcId: r.kc_id,
      verdict: r.verdict,
      disputed: r.disputed,
      mistake: r.mistake,
      change: changes.get(r.id) ?? null,
      createdAt: r.created_at,
    })),
    kcNames: new Map(kcs.map((k) => [k.id, k.name])),
  };
}
