import "server-only";
import { loadExamSources } from "@/features/plan/server";
import {
  deleteJudgedPhotos,
  judgeExamAnswer,
} from "@/features/tasks/server/exam-grading";
import type { Draft, Job } from "@/features/tasks/workflows/prepare-steps";
import { RATE_LIMITED_STEP_RETRIES } from "@/features/usage/server";
import { paceCall } from "@/lib/ai/pacing";
import { createAdminClient } from "@/lib/supabase/admin";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/**
 * The steps of a Mock exam's workflows (#630): its tasks prepared from the
 * exam's Exercises, the hand-in by the clock, and the feedback.
 */

/** Calls a Student doesn't wait for leave this many of each minute free. */
const LEFT_FREE = 2;

type Run = {
  id: string;
  owner: string;
  course_id: string;
  exam_id: string;
  started_on: string | null;
};

async function loadRun(
  supabase: AdminSupabase,
  runId: string,
): Promise<Run | null> {
  const { data, error } = await supabase
    .from("exam_runs")
    .select("id, owner, course_id, exam_id, started_on")
    .eq("id", runId)
    .maybeSingle();
  if (error) failed("Loading the Mock exam", error);
  return data;
}

const TASK_FIELDS =
  "statement, pictures, steps, solution, final_answers, unsure" as const;

/**
 * A job for each Exercise of the exam that has no task in the run yet, in
 * printed order. An Exercise prepared earlier, for a session or another
 * run, gets a copy of that task without a call. Null when the run was
 * dropped.
 */
export async function examJobs(runId: string): Promise<Job[] | null> {
  "use step";
  const supabase = createAdminClient();
  const run = await loadRun(supabase, runId);
  if (!run) return null;
  const [sources, own] = await Promise.all([
    loadExamSources(supabase, run.course_id, run.exam_id),
    supabase.from("tasks").select("exercise_id").eq("exam_run_id", run.id),
  ]);
  if (own.error) failed("Loading the Mock exam's tasks", own.error);
  const done = new Set(own.data.map((task) => task.exercise_id));
  const missing = sources.exercises.filter((e) => !done.has(e.id));
  if (missing.length === 0) return [];

  const earlier = await supabase
    .from("tasks")
    .select(`id, exercise_id, created_at, ${TASK_FIELDS}, task_kcs(kc_id)`)
    .eq("course_id", run.course_id)
    .eq("kind", "exercise")
    .in(
      "exercise_id",
      missing.map((e) => e.id),
    )
    .not("steps", "is", null)
    .order("created_at", { ascending: false });
  if (earlier.error) failed("Loading the earlier tasks", earlier.error);
  const jobs: Job[] = [];
  for (const exercise of missing) {
    const copy = earlier.data.find((t) => t.exercise_id === exercise.id);
    if (!copy) {
      jobs.push({
        kcIds: exercise.kcIds,
        choice: { kind: "exercise", exerciseId: exercise.id },
        retry: null,
      });
      continue;
    }
    await insertTask(supabase, run, {
      exerciseId: exercise.id,
      statement: copy.statement,
      pictures: copy.pictures,
      steps: copy.steps,
      solution: copy.solution,
      finalAnswers: copy.final_answers,
      unsure: copy.unsure,
      kcIds: copy.task_kcs.map((link) => link.kc_id),
    });
  }
  return jobs;
}
examJobs.maxRetries = RATE_LIMITED_STEP_RETRIES;

type TaskFields = {
  exerciseId: string;
  statement: string;
  pictures: unknown;
  steps: unknown;
  solution: string | null;
  finalAnswers: unknown;
  unsure: string | null;
  kcIds: string[];
};

async function insertTask(
  supabase: AdminSupabase,
  run: Run,
  fields: TaskFields,
): Promise<void> {
  const owned = { owner: run.owner, course_id: run.course_id };
  const task = await supabase
    .from("tasks")
    .insert({
      ...owned,
      exam_run_id: run.id,
      kind: "exercise",
      exercise_id: fields.exerciseId,
      statement: fields.statement,
      pictures: fields.pictures as string[],
      steps: fields.steps as [],
      solution: fields.solution,
      final_answers: fields.finalAnswers as [],
      unsure: fields.unsure?.slice(0, 2000) ?? null,
    })
    .select("id")
    .single();
  if (task.error) failed("Storing a Mock exam task", task.error);
  if (fields.kcIds.length === 0) return;
  const links = await supabase.from("task_kcs").insert(
    fields.kcIds.map((kcId) => ({
      ...owned,
      task_id: task.data.id,
      kc_id: kcId,
    })),
  );
  if (links.error) failed("Storing a Mock exam task's KCs", links.error);
}

/**
 * Stores an Exercise of the exam as a task of the run, as printed. With a
 * draft, its steps; `unsure` says why the AI is unsure of them. Without one,
 * after two failed drafts, each KC of the Exercise is a step, and the AI is
 * unsure. Nothing when the run was dropped or the task is already there.
 */
export async function storeExamTask(
  runId: string,
  job: Job,
  draft: Extract<Draft, { ok: true }> | null,
  unsure: string | null,
): Promise<void> {
  "use step";
  if (job.choice.kind !== "exercise") return;
  const exerciseId = job.choice.exerciseId;
  const supabase = createAdminClient();
  const run = await loadRun(supabase, runId);
  if (!run) return;
  const there = await supabase
    .from("tasks")
    .select("id")
    .eq("exam_run_id", run.id)
    .eq("exercise_id", exerciseId)
    .limit(1);
  if (there.error) failed("Loading the Mock exam's tasks", there.error);
  if (there.data.length > 0) return;
  if (draft && !draft.untestable) {
    await insertTask(supabase, run, {
      exerciseId,
      statement: draft.statement,
      pictures: draft.pictures,
      steps: draft.steps,
      solution: draft.solution,
      finalAnswers: draft.finalAnswers,
      unsure,
      kcIds: job.kcIds,
    });
    return;
  }
  const sources = await loadExamSources(supabase, run.course_id, run.exam_id);
  const printed = sources.exercises.find((e) => e.id === exerciseId);
  if (!printed) return;
  const kcs = await supabase
    .from("kcs")
    .select("id, name, description")
    .in("id", printed.kcIds);
  if (kcs.error) failed("Loading the KCs", kcs.error);
  const kc = new Map(kcs.data.map((row) => [row.id, row]));
  await insertTask(supabase, run, {
    exerciseId,
    statement: printed.statement,
    pictures: printed.pictures.map((p) => p.ref),
    steps: printed.kcIds.flatMap((id) => {
      const row = kc.get(id);
      return row
        ? [{ kcId: id, shows: `${row.name}: ${row.description}` }]
        : [];
    }),
    solution: printed.solution,
    finalAnswers: printed.finalAnswers ?? [],
    unsure:
      draft?.untestable ?? unsure ?? "No solution in steps could be made.",
    kcIds: printed.kcIds,
  });
}
storeExamTask.maxRetries = RATE_LIMITED_STEP_RETRIES;

/** Marks the run prepared, or its preparation failed. */
export async function finishPreparation(
  runId: string,
  ok: boolean,
): Promise<void> {
  "use step";
  const { error } = await createAdminClient()
    .from("exam_runs")
    .update(
      ok
        ? { prepared_at: new Date().toISOString(), preparation_failed: false }
        : { preparation_failed: true },
    )
    .eq("id", runId);
  if (error) failed("Storing the preparation", error);
}

/** When the clock of a started run reaches zero; null before the start. */
export async function examClockEnd(runId: string): Promise<string | null> {
  "use step";
  const { data, error } = await createAdminClient()
    .from("exam_runs")
    .select("started_at, minutes")
    .eq("id", runId)
    .maybeSingle();
  if (error) failed("Loading the Mock exam", error);
  if (!data?.started_at) return null;
  return new Date(
    Date.parse(data.started_at) + data.minutes * 60_000,
  ).toISOString();
}

/**
 * Hands the run in as it is stored, unless the Student did: of two hand-ins
 * at once, one wins. True when this one did.
 */
export async function handInByClock(runId: string): Promise<boolean> {
  "use step";
  const { data, error } = await createAdminClient()
    .from("exam_runs")
    .update({ handed_in_at: new Date().toISOString() })
    .eq("id", runId)
    .is("handed_in_at", null)
    .not("started_at", "is", null)
    .select("id");
  if (error) failed("Handing in the Mock exam", error);
  return data.length > 0;
}

/** The run's tasks that have an answer to judge, and the run's day. */
export async function examAnswersToJudge(
  runId: string,
): Promise<{ taskIds: string[]; day: string } | null> {
  "use step";
  const supabase = createAdminClient();
  const run = await loadRun(supabase, runId);
  if (!run?.started_on) return null;
  const { data, error } = await supabase
    .from("tasks")
    .select("id, answers!inner(text, photos, judgement)")
    .eq("exam_run_id", run.id)
    .order("created_at");
  if (error) failed("Loading the Mock exam's answers", error);
  return {
    taskIds: data
      .filter((task) =>
        task.answers.some(
          (a) =>
            a.judgement === null &&
            (Boolean(a.text?.trim()) ||
              (Array.isArray(a.photos) && a.photos.length > 0)),
        ),
      )
      .map((task) => task.id),
    day: run.started_on,
  };
}

/** One `feedback` call on an answered task, paced as background work. */
export async function judgeExamTask(taskId: string, day: string) {
  "use step";
  await paceCall(LEFT_FREE);
  return judgeExamAnswer(createAdminClient(), taskId, day);
}
judgeExamTask.maxRetries = RATE_LIMITED_STEP_RETRIES;

/** The feedback is there: the run is graded and the judged photos go. */
export async function finishGrading(runId: string): Promise<void> {
  "use step";
  const supabase = createAdminClient();
  const { error } = await supabase
    .from("exam_runs")
    .update({ graded_at: new Date().toISOString() })
    .eq("id", runId);
  if (error) failed("Storing the feedback's end", error);
  await deleteJudgedPhotos(supabase, runId);
}
