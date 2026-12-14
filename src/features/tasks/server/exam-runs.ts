import "server-only";
import { start } from "workflow/api";
import { takesAnswers } from "@/features/tasks/domain/exam";
import { schedulePhotoExpiry } from "@/features/tasks/server/photo-expiry";
import {
  deleteJudgedPhotos,
  judgeExamAnswer,
} from "@/features/tasks/server/exam-grading";
import {
  ensureAnswer,
  loadTask,
  updateAnswer,
} from "@/features/tasks/server/task-answer";
import {
  gradeExamRun,
  runExamClock,
} from "@/features/tasks/workflows/exam-clock";
import { prepareExamRun } from "@/features/tasks/workflows/prepare-exam";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/**
 * What the Student does with a Mock exam, on their session client:
 * prepare one, start it, save answers while the clock runs, hand it in, and
 * try a failed feedback again. Row Level Security keeps it to their own.
 */

/**
 * Prepares a run of an old exam with its minutes. A run that wasn't started
 * is dropped for it; one that runs blocks it. Null when it can't start.
 */
export async function prepareMockExam(
  supabase: Supabase,
  request: { courseId: string; examId: string; minutes: number },
): Promise<{ runId: string } | null> {
  const open = await supabase
    .from("exam_runs")
    .select("id, started_at")
    .eq("course_id", request.courseId)
    .is("handed_in_at", null);
  if (open.error) failed("Loading the open Mock exam", open.error);
  if (open.data.some((run) => run.started_at !== null)) return null;
  if (open.data.length > 0) {
    const dropped = await supabase
      .from("exam_runs")
      .delete()
      .in(
        "id",
        open.data.map((run) => run.id),
      )
      .is("started_at", null);
    if (dropped.error) failed("Dropping the Mock exam", dropped.error);
  }
  const run = await supabase
    .from("exam_runs")
    .insert({
      course_id: request.courseId,
      exam_id: request.examId,
      minutes: request.minutes,
    })
    .select("id")
    .single();
  if (run.error) {
    console.error("Storing the Mock exam failed:", run.error);
    return null;
  }
  try {
    await start(prepareExamRun, [run.data.id]);
  } catch (error) {
    console.error("Starting the Mock exam's preparation failed:", error);
    await supabase.from("exam_runs").delete().eq("id", run.data.id);
    return null;
  }
  return { runId: run.data.id };
}

/**
 * Starts a prepared run on the server's clock, with the Student's day for
 * its results, and the workflow that hands it in at the end. False when it
 * isn't prepared or already started.
 */
export async function startMockExam(
  supabase: Supabase,
  runId: string,
  day: string,
): Promise<boolean> {
  const started = await supabase
    .from("exam_runs")
    .update({ started_at: new Date().toISOString(), started_on: day })
    .eq("id", runId)
    .not("prepared_at", "is", null)
    .is("started_at", null)
    .select("id");
  if (started.error) failed("Starting the Mock exam", started.error);
  if (started.data.length === 0) return false;
  try {
    await start(runExamClock, [runId]);
  } catch (error) {
    // Without its clock the run would never be handed in once the page closes.
    console.error("Starting the Mock exam's clock failed:", error);
    await supabase
      .from("exam_runs")
      .update({ started_at: null, started_on: null })
      .eq("id", runId);
    return false;
  }
  return true;
}

/**
 * Saves what the Student wrote or photographed for a task of a running
 * Mock exam. False when the run takes no answers any more.
 */
export async function saveExamAnswer(
  supabase: Supabase,
  request: {
    runId: string;
    taskId: string;
    text: string | null;
    photos: string[];
  },
): Promise<boolean> {
  const run = await supabase
    .from("exam_runs")
    .select("started_at, minutes, handed_in_at")
    .eq("id", request.runId)
    .maybeSingle();
  if (run.error) failed("Loading the Mock exam", run.error);
  if (
    !run.data ||
    !takesAnswers(
      {
        startedAt: run.data.started_at,
        minutes: run.data.minutes,
        handedInAt: run.data.handed_in_at,
      },
      new Date(),
    )
  )
    return false;
  const task = await loadTask(supabase, request.taskId);
  if (task?.examRunId !== request.runId) return false;
  const answer = await ensureAnswer(supabase, task);
  await updateAnswer(supabase, answer.id, {
    text: request.text,
    photos: request.photos,
  });
  // Saved again on every change: one deletion per answer is enough.
  if (answer.photos.length === 0)
    await schedulePhotoExpiry(answer.id, request.photos);
  return true;
}

/**
 * Hands in a started run and starts its feedback. Of two hand-ins at once,
 * the Student's and the clock's, one wins; false for the other.
 */
export async function handInMockExam(
  supabase: Supabase,
  runId: string,
): Promise<boolean> {
  const handed = await supabase
    .from("exam_runs")
    .update({ handed_in_at: new Date().toISOString() })
    .eq("id", runId)
    .is("handed_in_at", null)
    .not("started_at", "is", null)
    .select("id");
  if (handed.error) failed("Handing in the Mock exam", handed.error);
  if (handed.data.length === 0) return false;
  try {
    await start(gradeExamRun, [runId]);
  } catch (error) {
    console.error("Starting the Mock exam's feedback failed:", error);
  }
  return true;
}

/** The feedback on one task whose call failed, once the run is graded. */
export async function retryExamFeedback(
  supabase: Supabase,
  taskId: string,
): Promise<"judged" | "failed" | "closed"> {
  const task = await supabase
    .from("tasks")
    .select("exam_run_id, exam_runs(graded_at, started_on)")
    .eq("id", taskId)
    .maybeSingle();
  if (task.error) failed("Loading the task", task.error);
  const run = task.data?.exam_runs;
  if (!task.data?.exam_run_id || !run?.graded_at || !run.started_on)
    return "closed";
  const outcome = await judgeExamAnswer(supabase, taskId, run.started_on);
  if (outcome === "judged")
    await deleteJudgedPhotos(supabase, task.data.exam_run_id);
  return outcome;
}
