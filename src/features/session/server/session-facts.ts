import "server-only";
import { buildPlan, type Verdict } from "@/features/plan";
import { loadKcStates, loadPlanInput } from "@/features/plan/server";
import type {
  CourseFacts,
  Need,
  Preparation,
  SessionFacts,
  TaskFact,
} from "@/features/session/domain/next-step";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/** A session as the next step and the preparation read it. */
export type SessionRow = {
  id: string;
  owner: string;
  course_id: string;
  chapter_id: string | null;
  started_on: string;
  finished_at: string | null;
  self_rating: string | null;
  chapter_read_on: string | null;
};

const SESSION_COLUMNS =
  "id, owner, course_id, chapter_id, started_on, finished_at, self_rating, chapter_read_on";

/** The Course's open session; null when none is open. */
export async function loadOpenSessionRow(
  supabase: Supabase,
  courseId: string,
): Promise<SessionRow | null> {
  const { data, error } = await supabase
    .from("sessions")
    .select(SESSION_COLUMNS)
    .eq("course_id", courseId)
    .is("finished_at", null)
    .maybeSingle();
  if (error) failed("Loading the open session", error);
  return data;
}

/**
 * What the Course's plan, levels and chapters say beyond one session, with
 * `today` the Student's local day. On the admin client or a Student's
 * session client.
 */
async function loadCourseFacts(
  supabase: Supabase,
  courseId: string,
  today: string,
): Promise<CourseFacts> {
  const { input, examDate } = await loadPlanInput(supabase, courseId);
  const [states, taught, judged, read] = await Promise.all([
    loadKcStates(supabase, courseId, examDate),
    supabase
      .from("chapter_kcs")
      .select("kc_id, chapter_id")
      .eq("course_id", courseId),
    supabase
      .from("results")
      .select("kc_id")
      .eq("course_id", courseId)
      .eq("day", today)
      .eq("disputed", false),
    supabase
      .from("sessions")
      .select("chapter_id, chapter_read_on")
      .eq("course_id", courseId)
      .not("chapter_read_on", "is", null),
  ]);
  if (taught.error) failed("Loading the taught KCs", taught.error);
  if (judged.error) failed("Loading today's verdicts", judged.error);
  if (read.error) failed("Loading the read chapters", read.error);
  // A chapter counts as read on the day the Student pressed on from it.
  const readDay = new Map(
    read.data.flatMap((row) =>
      row.chapter_id ? [[row.chapter_id, row.chapter_read_on] as const] : [],
    ),
  );
  const readOn = new Map<string, string>();
  for (const row of taught.data) {
    const day = readDay.get(row.chapter_id);
    const earlier = readOn.get(row.kc_id);
    if (day && (!earlier || day < earlier)) readOn.set(row.kc_id, day);
  }
  const learned = new Set(
    [...states]
      .filter(([, s]) => s.level === "alone" || s.level === "kept")
      .map(([id]) => id),
  );
  return {
    kcs: input.kcs,
    prerequisites: input.prerequisites,
    exercises: input.exercises,
    entries: buildPlan({ ...input, learned }).entries.map((entry) => ({
      kcId: entry.kcId,
      priority: entry.priority,
      learned: entry.learned,
    })),
    states,
    chapterOf: new Map(taught.data.map((row) => [row.kc_id, row.chapter_id])),
    readOn,
    judgedToday: new Set(judged.data.map((row) => row.kc_id)),
  };
}

/** The Course's last preparation, as the next step reads it. */
async function loadPreparation(
  supabase: Supabase,
  courseId: string,
): Promise<Preparation> {
  const { data, error } = await supabase
    .from("session_preparations")
    .select("status, need")
    .eq("course_id", courseId)
    .maybeSingle();
  if (error) failed("Loading the preparation", error);
  const status =
    data?.status === "preparing" || data?.status === "failed"
      ? data.status
      : "idle";
  // Written by the workflow from a `Need`.
  return { status, need: (data?.need as Need | null) ?? null };
}

/**
 * Everything the next step of a session is calculated from.
 */
export async function loadSessionFacts(
  supabase: Supabase,
  session: SessionRow,
  today: string,
): Promise<SessionFacts> {
  const [quick, tasks, chapter, course, preparation] = await Promise.all([
    supabase
      .from("tasks")
      .select(
        "id, created_at, correct_choice, task_kcs(kc_id), answers(choice)",
      )
      .eq("session_id", session.id)
      .eq("kind", "quick"),
    supabase
      .from("tasks")
      .select(
        "id, kind, earlier, created_at, steps, task_kcs(kc_id), answers(id, results(kc_id, verdict, day, disputed, created_at))",
      )
      .eq("session_id", session.id)
      .neq("kind", "quick"),
    session.chapter_id
      ? supabase
          .from("chapter_kcs")
          .select("kc_id")
          .eq("chapter_id", session.chapter_id)
          .order("position")
      : null,
    loadCourseFacts(supabase, session.course_id, today),
    loadPreparation(supabase, session.course_id),
  ]);
  if (quick.error) failed("Loading the quick questions", quick.error);
  if (tasks.error) failed("Loading the session's tasks", tasks.error);
  if (chapter?.error) failed("Loading the chapter's KCs", chapter.error);

  return {
    today,
    session: {
      startedOn: session.started_on,
      finished: session.finished_at !== null,
      selfRating: session.self_rating as SessionFacts["session"]["selfRating"],
      chapterRead: session.chapter_read_on !== null,
    },
    quick: quick.data.map((task) => {
      const answer = task.answers[0];
      return {
        id: task.id,
        kcIds: task.task_kcs.map((link) => link.kc_id),
        createdAt: task.created_at,
        answered: answer !== undefined,
        right: answer?.choice != null && answer.choice === task.correct_choice,
      };
    }),
    chapter:
      session.chapter_id && chapter
        ? {
            id: session.chapter_id,
            kcIds: chapter.data.map((row) => row.kc_id),
          }
        : null,
    tasks: tasks.data.map((task): TaskFact => {
      const results = task.answers
        .flatMap((answer) => answer.results)
        .filter((result) => !result.disputed)
        .toSorted((a, b) => a.created_at.localeCompare(b.created_at));
      return {
        id: task.id,
        kind: task.kind as TaskFact["kind"],
        earlier: task.earlier,
        kcIds: task.task_kcs.map((link) => link.kc_id),
        createdAt: task.created_at,
        begun: task.answers.length > 0,
        ready: task.steps !== null,
        settledOn:
          task.answers.flatMap((answer) => answer.results)[0]?.day ?? null,
        verdicts: Object.fromEntries(
          results.map((result) => [result.kc_id, result.verdict as Verdict]),
        ),
      };
    }),
    course,
    preparation,
  };
}
