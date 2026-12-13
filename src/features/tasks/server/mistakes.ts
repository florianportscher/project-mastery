import "server-only";
import { askChapter } from "@/features/chapters/server";
import { loadKcStates } from "@/features/plan/server";
import { loadTask } from "@/features/tasks/server/task-answer";
import { paceCall } from "@/lib/ai/pacing";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/**
 * After a wrong verdict (#627), the passage of its chapter is improved.
 */

/** Leave this many calls a minute free for what a Student waits for. */
const LEFT_FREE = 2;

/** Wrong verdicts in a row after which the KC is explained in another way. */
const WRONG_IN_A_ROW = 3;

/**
 * After a settled answer, improves the passage of each KC judged wrong:
 * one `ask` per chapter with the mistakes as the question. After three
 * wrong in a row with no Prerequisite below Alone, `ask` explains it in
 * another way; with one, that Prerequisite comes first in the next
 * session. Meant for the background, after the reply.
 */
export async function improveAfterMistakes(
  supabase: Supabase,
  taskId: string,
): Promise<void> {
  const task = await loadTask(supabase, taskId);
  if (!task?.answer?.settled) return;
  const wrong = await supabase
    .from("results")
    .select("kc_id, mistake, kcs(name)")
    .eq("answer_id", task.answer.id)
    .eq("verdict", "wrong")
    .eq("disputed", false);
  if (wrong.error) failed("Loading the wrong verdicts", wrong.error);
  if (wrong.data.length === 0) return;
  const kcIds = wrong.data.map((row) => row.kc_id);
  const [chapters, links, states] = await Promise.all([
    supabase
      .from("chapter_kcs")
      .select("chapter_id, kc_id")
      .eq("course_id", task.courseId)
      .in("kc_id", kcIds),
    supabase
      .from("prerequisite_links")
      .select("from_kc, to_kc")
      .eq("course_id", task.courseId)
      .in("to_kc", kcIds),
    loadKcStates(supabase, task.courseId, null),
  ]);
  if (chapters.error) failed("Loading the chapters", chapters.error);
  if (links.error) failed("Loading the Prerequisites", links.error);
  const weak = (id: string) => {
    const level = states.get(id)?.level ?? "new";
    return level === "new" || level === "with_help";
  };

  const questions = new Map<string, string[]>();
  for (const row of wrong.data) {
    const chapterId = chapters.data.find(
      (c) => c.kc_id === row.kc_id,
    )?.chapter_id;
    if (!chapterId) continue;
    const name = row.kcs?.name ?? "";
    const mistake = row.mistake ?? "";
    const again =
      (states.get(row.kc_id)?.wrongInARow ?? 0) >= WRONG_IN_A_ROW &&
      !links.data.some((l) => l.to_kc === row.kc_id && weak(l.from_kc));
    const question = again
      ? `I got "${name}" wrong ${WRONG_IN_A_ROW} times in a row, last time: ${mistake} Explain it in another way.`
      : `In a task on "${name}" I made this mistake: ${mistake} Improve the passage that teaches it, so I don't make it again.`;
    questions.set(chapterId, [...(questions.get(chapterId) ?? []), question]);
  }
  for (const [chapterId, asked] of questions) {
    await paceCall(LEFT_FREE);
    await askChapter(supabase, chapterId, {
      question: asked.join("\n\n"),
      passage: null,
    });
  }
}
