import "server-only";
import { checkEachAnswer } from "@/features/knowledge-map/server";
import { schedulePhotoExpiry } from "@/features/tasks/server/photo-expiry";
import {
  feedbackSchema,
  feedbackSettings,
  type FeedbackOutput,
  type Photo,
} from "@/features/tasks/ai/feedback";
import {
  judgementOf,
  liftWhenFinalRight,
  needsCorrection,
  type JudgedStep,
} from "@/features/tasks/domain/verdicts";
import {
  callScope,
  claimJudgement,
  ensureAnswer,
  loadContext,
  loadTask,
  settle,
  updateAnswer,
  type AnswerRow,
  type TaskRow,
} from "@/features/tasks/server/task-answer";
import { meteredStream } from "@/features/usage/server";
import { MATERIALS_BUCKET } from "@/lib/supabase/buckets";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/**
 * Handing in an answer: the `feedback` call on what the Student
 * typed or photographed, one correction, and one verdict per KC once the
 * answer is settled. Feedback ignores the Daily limit, since the answer is
 * already handed in.
 */

export type JudgeOutcome =
  /** Judged; `settled` once its verdicts are stored. */
  | { kind: "judged"; settled: boolean }
  /** The photos can't be read: the Student sends another one. */
  | { kind: "unreadable" }
  /** No such task, or it can't be handed in or corrected now. */
  | { kind: "closed" }
  | { kind: "failed" };
async function loadPhotos(
  supabase: Supabase,
  paths: readonly string[],
): Promise<Photo[]> {
  return Promise.all(
    paths.map(async (path) => {
      const { data, error } = await supabase.storage
        .from(MATERIALS_BUCKET)
        .download(path);
      if (error) failed("Loading a photo", error);
      return {
        bytes: new Uint8Array(await data.arrayBuffer()),
        mediaType: data.type || "image/jpeg",
      };
    }),
  );
}

const judgementText = (task: TaskRow, judgement: readonly JudgedStep[]) =>
  task.steps
    .map((_, i) => {
      const line = judgement.find((l) => l.step === i);
      return `${i + 1}. ${line?.judgement ?? "open"}: ${line?.reason ?? ""}`;
    })
    .join("\n");

/**
 * One `feedback` call on an answer, as stored judgement lines: the steps,
 * lifted when code finds every final answer right, and the Prerequisites
 * used. Null when the call failed.
 */
export async function judge(
  supabase: Supabase,
  task: TaskRow,
  answer: {
    text: string | null;
    photos: string[];
    earlier: { answer: string; judgement: JudgedStep[] } | null;
  },
): Promise<
  | { readable: true; read: string | null; judgement: JudgedStep[] }
  | { readable: false }
  | null
> {
  const [context, photos] = await Promise.all([
    loadContext(supabase, task),
    loadPhotos(supabase, answer.photos),
  ]);
  let output: FeedbackOutput;
  try {
    const result = await meteredStream(
      supabase,
      { ...callScope(task, "feedback"), dailyLimit: "ignore" },
      {
        ...feedbackSettings({
          language: context.language,
          statement: task.statement,
          pictures: context.pictures,
          steps: context.steps,
          solution: task.solution,
          labels: task.finalAnswers.map((key) => key.label),
          prerequisites: context.prerequisites,
          text: answer.text,
          photos,
          earlier: answer.earlier && {
            answer: answer.earlier.answer,
            judgement: judgementText(task, answer.earlier.judgement),
          },
        }),
        maxRetries: 1,
      },
    );
    if (!result) return null;
    output = feedbackSchema.parse(await result.output);
  } catch (error) {
    console.warn(
      `The feedback call failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  }
  if (photos.length > 0 && !output.readable) return { readable: false };

  const steps = task.steps.flatMap((step, i): JudgedStep[] => {
    const line = output.steps.find((s) => s.step === i + 1);
    return line
      ? [
          {
            step: i,
            kcId: step.kcId,
            judgement: judgementOf(line.flaws),
            reason: line.reason.trim(),
            flaws: line.flaws.map((flaw) => ({
              kind: flaw.kind,
              what: flaw.what.trim(),
            })),
          },
        ]
      : [];
  });
  const prerequisites = [...new Set(output.prerequisites)].flatMap(
    (n): JudgedStep[] => {
      const kc = context.prerequisites[n - 1];
      return kc
        ? [{ step: null, kcId: kc.id, judgement: "right", reason: "" }]
        : [];
    },
  );
  const checks = checkEachAnswer(task.finalAnswers, output.finalAnswers);
  const finalRight =
    checks.length > 0 && checks.every((check) => check === "match");
  return {
    readable: true,
    read: photos.length > 0 ? output.read.trim() : null,
    judgement: liftWhenFinalRight([...steps, ...prerequisites], finalRight),
  };
}
/**
 * Hands in an answer: typed text or photos (storage paths in
 * `course-files` the Student can read). The answer is judged; without
 * anything wrong or open it is settled, else the Student may correct it
 * once. Photos that can't be read give no judgement.
 */
export async function handInAnswer(
  supabase: Supabase,
  taskId: string,
  request: { text: string | null; photos: string[]; day: string },
): Promise<JudgeOutcome> {
  const task = await loadTask(supabase, taskId);
  if (!task || task.examRunId || task.answer?.judgement || task.answer?.settled)
    return { kind: "closed" };
  const answer = await ensureAnswer(supabase, task);
  await updateAnswer(supabase, answer.id, {
    text: request.text,
    photos: request.photos,
  });
  await schedulePhotoExpiry(answer.id, request.photos);
  const judged = await judge(supabase, task, { ...request, earlier: null });
  if (!judged) return { kind: "failed" };
  if (!judged.readable) return { kind: "unreadable" };
  const won = await claimJudgement(supabase, answer.id, "judgement", {
    read: judged.read,
    judgement: judged.judgement,
  });
  // Another request judged it first.
  if (!won) return { kind: "closed" };
  if (needsCorrection(task.steps, judged.judgement)) {
    return { kind: "judged", settled: false };
  }
  await settle(
    supabase,
    task,
    { ...answer, judgement: judged.judgement },
    request.day,
  );
  return { kind: "judged", settled: true };
}

/** The answer as the Student wrote it, or as it was read from the photos. */
const answerText = (answer: AnswerRow) =>
  [answer.text, answer.read].filter(Boolean).join("\n\n") || "Nothing.";

/**
 * The one correction after the feedback, typed or on photos: the answer is
 * judged again as it stands now and settled.
 */
export async function correctAnswer(
  supabase: Supabase,
  taskId: string,
  request: { text: string | null; photos: string[]; day: string },
): Promise<JudgeOutcome> {
  const task = await loadTask(supabase, taskId);
  const answer = task?.answer;
  if (
    !task ||
    task.examRunId ||
    !answer?.judgement ||
    answer.corrected ||
    answer.settled
  )
    return { kind: "closed" };
  const judged = await judge(supabase, task, {
    ...request,
    earlier: { answer: answerText(answer), judgement: answer.judgement },
  });
  if (!judged) return { kind: "failed" };
  if (!judged.readable) return { kind: "unreadable" };
  const correction =
    [request.text?.trim(), judged.read].filter(Boolean).join("\n\n") || null;
  const won = await claimJudgement(supabase, answer.id, "corrected_judgement", {
    photos: [...answer.photos, ...request.photos],
    correction,
    corrected_judgement: judged.judgement,
  });
  // Another request corrected it first.
  if (!won) return { kind: "closed" };
  await schedulePhotoExpiry(answer.id, request.photos);
  await settle(
    supabase,
    task,
    { ...answer, correction, corrected: judged.judgement },
    request.day,
  );
  return { kind: "judged", settled: true };
}

/**
 * The Student corrected what the AI read from their photos: the answer, or
 * its correction, is judged again from that text. Verdicts already stored
 * for it are taken out of the count, and the new ones replace them.
 */
export async function judgeReadAgain(
  supabase: Supabase,
  taskId: string,
  request: { read: string; day: string },
): Promise<JudgeOutcome> {
  const task = await loadTask(supabase, taskId);
  const answer = task?.answer;
  if (!task || task.examRunId || !answer?.judgement || !request.read.trim())
    return { kind: "closed" };
  const correcting = answer.corrected !== null;
  const judged = await judge(supabase, task, {
    text: correcting
      ? request.read
      : [answer.text, request.read].filter(Boolean).join("\n\n"),
    photos: [],
    earlier: correcting
      ? {
          answer: [answer.text, answer.read].filter(Boolean).join("\n\n"),
          judgement: answer.judgement,
        }
      : null,
  });
  if (!judged?.readable) return { kind: "failed" };
  const changed: AnswerRow = correcting
    ? { ...answer, correction: request.read, corrected: judged.judgement }
    : { ...answer, read: request.read, judgement: judged.judgement };
  await updateAnswer(
    supabase,
    answer.id,
    correcting
      ? { correction: request.read, corrected_judgement: judged.judgement }
      : { read: request.read, judgement: judged.judgement },
  );
  if (answer.settled) {
    const { error } = await supabase
      .from("results")
      .update({ disputed: true })
      .eq("answer_id", answer.id);
    if (error) failed("Taking the old verdicts out", error);
  }
  const settles =
    answer.settled ||
    correcting ||
    !needsCorrection(task.steps, judged.judgement);
  if (settles) await settle(supabase, task, changed, request.day);
  return { kind: "judged", settled: settles };
}

/**
 * Settles an answer the Student leaves as it is, such as without the
 * correction: what was judged counts, and a mistake stays wrong. A task
 * left untouched gets no verdict.
 */
export async function settleAnswer(
  supabase: Supabase,
  taskId: string,
  day: string,
): Promise<void> {
  const task = await loadTask(supabase, taskId);
  if (!task?.answer || task.examRunId || task.answer.settled) return;
  if (!task.answer.judgement && task.answer.help.length === 0) return;
  await settle(supabase, task, task.answer, day);
}
