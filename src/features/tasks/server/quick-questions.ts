import "server-only";
import {
  quickQuestionsSchema,
  quickQuestionsSettings,
} from "@/features/tasks/ai/quick-questions";
import { loadCourseLanguage } from "@/features/ingestion/server";
import { meteredStream } from "@/features/usage/server";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/** The most quick questions before a chapter. */
const MOST_QUESTIONS = 2;
/** The most wrong choices; with the right one and "I don't know", five. */
const MOST_WRONG = 3;

export type QuickQuestionsRequest = {
  studentId: string;
  courseId: string;
  sessionId: string;
  /** The next KCs and the basics they build on (`quickQuestionKcs`). */
  next: readonly string[];
  basics: readonly string[];
};

/**
 * Writes one or two quick questions for a session with the
 * `quick-questions` call and stores them as tasks with the KCs they ask
 * about, the right choice at a random place. On the admin client, since
 * only the app writes tasks; a caller that runs in the background paces it.
 * "daily-limit" and "failed" store nothing.
 */
export async function writeQuickQuestions(
  supabase: AdminSupabase,
  request: QuickQuestionsRequest,
): Promise<"written" | "daily-limit" | "failed"> {
  const { studentId, courseId, sessionId } = request;
  const ids = [...request.next, ...request.basics];
  const [kcs, language] = await Promise.all([
    supabase
      .from("kcs")
      .select("id, name, description")
      .eq("course_id", courseId)
      .in("id", ids),
    loadCourseLanguage(supabase, courseId),
  ]);
  if (kcs.error) failed("Loading the KCs", kcs.error);
  const byId = new Map(kcs.data.map((kc) => [kc.id, kc]));
  const known = (list: readonly string[]) =>
    list.flatMap((id) => byId.get(id) ?? []);
  const numbered = [...known(request.next), ...known(request.basics)];

  let answer;
  try {
    const result = await meteredStream(
      supabase,
      {
        studentId,
        task: "tutoring",
        traceName: "quick-questions",
        metadata: { courseId, sessionId },
      },
      {
        ...quickQuestionsSettings({
          language: language.name,
          next: known(request.next),
          basics: known(request.basics),
        }),
        maxRetries: 1,
      },
    );
    if (!result) return "daily-limit";
    answer = quickQuestionsSchema.parse(await result.output);
  } catch (error) {
    console.warn(
      `The quick-questions call failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return "failed";
  }

  const questions = answer.questions
    .filter((q) => q.question.trim() && q.wrong.length > 0)
    .slice(0, MOST_QUESTIONS);
  if (questions.length === 0) return "failed";
  for (const question of questions) {
    const choices = question.wrong.slice(0, MOST_WRONG);
    const correct = Math.floor(Math.random() * (choices.length + 1));
    choices.splice(correct, 0, question.right);
    const task = await supabase
      .from("tasks")
      .insert({
        owner: studentId,
        course_id: courseId,
        session_id: sessionId,
        kind: "quick",
        statement: question.question.trim(),
        choices,
        correct_choice: correct,
      })
      .select("id")
      .single();
    if (task.error) failed("Storing a quick question", task.error);
    const kcIds = new Set(
      question.kcs.flatMap((n) => numbered[n - 1]?.id ?? []),
    );
    if (kcIds.size === 0) continue;
    const links = await supabase.from("task_kcs").insert(
      [...kcIds].map((kcId) => ({
        task_id: task.data.id,
        kc_id: kcId,
        owner: studentId,
        course_id: courseId,
      })),
    );
    if (links.error) failed("Storing a quick question's KCs", links.error);
  }
  return "written";
}
