import "server-only";
import { helpSchema, helpSettings } from "@/features/tasks/ai/help";
import { stepText } from "@/features/tasks/domain/verdicts";
import {
  callScope,
  ensureAnswer,
  loadContext,
  loadTask,
  settle,
  updateAnswer,
  type HelpEntry,
} from "@/features/tasks/server/task-answer";
import { meteredStream } from "@/features/usage/server";
import type { Supabase } from "@/lib/supabase/types";

/**
 * Help while solving a task: hints and side questions with the `help`
 * call, which keeps to the Daily limit, and the solution, which is never
 * refused. The steps they give away count as With help.
 */

export type HelpOutcome =
  | { kind: "replied"; reply: string }
  | { kind: "closed" }
  | { kind: "daily-limit" }
  | { kind: "failed" };

/**
 * Shows the solution, which is never refused: the steps not yet right are
 * given away, and the answer is settled. Null for no such task.
 */
export async function showSolution(
  supabase: Supabase,
  taskId: string,
  day: string,
): Promise<{ solution: string } | null> {
  const task = await loadTask(supabase, taskId);
  if (!task || task.examRunId) return null;
  const answer = await ensureAnswer(supabase, task);
  const last = answer.corrected ?? answer.judgement ?? [];
  const solved = (i: number) =>
    last.some(
      (l) =>
        l.step === i && (l.judgement === "right" || l.judgement === "slip"),
    );
  const entry: HelpEntry = {
    kind: "solution",
    question: null,
    reply: "",
    steps: task.steps.flatMap((_, i) => (solved(i) ? [] : [i])),
  };
  const help = [...answer.help, entry];
  await updateAnswer(supabase, answer.id, { help });
  if (!answer.settled) await settle(supabase, task, { ...answer, help }, day);
  return {
    solution:
      task.solution ??
      task.steps.map((s, i) => `${i + 1}. ${stepText(s)}`).join("\n"),
  };
}

/**
 * "Give me a hint" (`question` null) or a side question while solving:
 * one `help` call with what the Student wrote so far and the help before.
 * The steps it gives away count as With help.
 */
export async function askForHelp(
  supabase: Supabase,
  taskId: string,
  request: { question: string | null; answer: string },
): Promise<HelpOutcome> {
  const task = await loadTask(supabase, taskId);
  // A Mock exam gives no help.
  if (!task || task.examRunId) return { kind: "closed" };
  const answer = await ensureAnswer(supabase, task);
  const context = await loadContext(supabase, task);
  const question = request.question?.trim() || null;
  let output;
  try {
    const result = await meteredStream(supabase, callScope(task, "help"), {
      ...helpSettings({
        language: context.language,
        statement: task.statement,
        pictures: context.pictures,
        steps: context.steps,
        solution: task.solution,
        answer: request.answer,
        earlier: answer.help
          .filter((entry) => entry.kind !== "solution")
          .map(({ question, reply }) => ({ question, reply })),
        question,
      }),
      maxRetries: 1,
    });
    if (!result) return { kind: "daily-limit" };
    output = helpSchema.parse(await result.output);
  } catch (error) {
    console.warn(
      `The help call failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { kind: "failed" };
  }
  const reply = output.reply.trim();
  const entry: HelpEntry = {
    kind: question ? "question" : "hint",
    question,
    reply,
    steps: [...new Set(output.steps)].flatMap((n) =>
      n >= 1 && n <= task.steps.length ? [n - 1] : [],
    ),
  };
  await updateAnswer(supabase, answer.id, { help: [...answer.help, entry] });
  return { kind: "replied", reply };
}
