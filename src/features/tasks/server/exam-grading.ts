import "server-only";
import { unsureJudgement } from "@/features/tasks/domain/exam";
import type { JudgedStep } from "@/features/tasks/domain/verdicts";
import { judge } from "@/features/tasks/server/answers";
import {
  loadTask,
  settle,
  updateAnswer,
} from "@/features/tasks/server/task-answer";
import { MATERIALS_BUCKET } from "@/lib/supabase/buckets";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/**
 * The feedback on a handed-in Mock exam (#630), on the admin client in its
 * workflow or on the Student's session client for Try again. Each answered
 * task gets one `feedback` call past the Daily limit, no correction and no
 * help: its verdicts count at once.
 */

const UNREADABLE = "The photo could not be read.";

/**
 * Judges one answered task of a handed-in run and stores its verdicts on
 * the run's day. A photo that can't be read leaves every step open; for a
 * task the AI is unsure of, a wrong step stays open. `failed` when the call
 * failed, so the task shows Try again; `closed` when there is nothing to
 * judge.
 */
export async function judgeExamAnswer(
  supabase: Supabase,
  taskId: string,
  day: string,
): Promise<"judged" | "failed" | "closed"> {
  const task = await loadTask(supabase, taskId);
  const answer = task?.answer;
  if (!task?.examRunId || !answer || answer.judgement) return "closed";
  if (!answer.text?.trim() && answer.photos.length === 0) return "closed";
  const judged = await judge(supabase, task, {
    text: answer.text,
    photos: answer.photos,
    earlier: null,
  });
  if (!judged) return "failed";
  const judgement: JudgedStep[] = !judged.readable
    ? task.steps.map((step, i) => ({
        step: i,
        kcId: step.kcId,
        judgement: "open",
        reason: UNREADABLE,
      }))
    : task.unsure
      ? unsureJudgement(judged.judgement)
      : judged.judgement;
  await updateAnswer(supabase, answer.id, {
    read: judged.readable ? judged.read : null,
    judgement,
  });
  await settle(supabase, task, { ...answer, judgement, help: [] }, day);
  return "judged";
}

/** Deletes the photos of a run's judged answers; failed ones keep theirs. */
export async function deleteJudgedPhotos(supabase: Supabase, runId: string) {
  const answers = await supabase
    .from("answers")
    .select("id, photos, tasks!inner(exam_run_id)")
    .eq("tasks.exam_run_id", runId)
    .not("judgement", "is", null);
  if (answers.error) failed("Loading the Mock exam's photos", answers.error);
  const withPhotos = answers.data.filter(
    (answer) => Array.isArray(answer.photos) && answer.photos.length > 0,
  );
  const paths = withPhotos.flatMap((answer) =>
    (answer.photos as unknown[]).filter((p) => typeof p === "string"),
  );
  if (paths.length === 0) return;
  const removed = await supabase.storage.from(MATERIALS_BUCKET).remove(paths);
  if (removed.error) {
    console.error("Deleting the Mock exam's photos failed:", removed.error);
    return;
  }
  const cleared = await supabase
    .from("answers")
    .update({ photos: [] })
    .in(
      "id",
      withPhotos.map((answer) => answer.id),
    );
  if (cleared.error) failed("Clearing the photos", cleared.error);
}
