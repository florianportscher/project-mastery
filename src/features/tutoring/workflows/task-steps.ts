import "server-only";
import type { FigurePage } from "@/features/tutoring/domain/figures";
import { MAX_EXPLANATIONS } from "@/features/tutoring/domain/session";
import {
  hasExplainedOverview,
  isOverview,
} from "@/features/tutoring/server/explained-overview";
import { readCourseFiles } from "@/features/tutoring/server/course-files";
import { moveTasks } from "@/features/tutoring/server/moved-pages";
import type { EarlierAnswer } from "@/features/tutoring/types";
import { noteEarlierHelp } from "@/features/tutoring/workflows/earlier-help";
import {
  courseOf,
  done,
  eventOf,
  lastTask,
  loadCourse,
  loadTopic,
  type TopicTaskRow,
} from "@/features/tutoring/workflows/topic-loading";
import type { Turn } from "@/features/tutoring/workflows/turn-steps";
import { recordEvent } from "@/features/tracking/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { failed } from "@/lib/supabase/failed";

/**
 * The steps of `learn-topic.ts` that give a task and take its answer, under
 * the rules of `topic-steps.ts`.
 */

/** Gives the Student a task that was solved before. */
export async function giveTask(
  run: Turn,
  task: {
    text: string;
    source: string;
    solution: string;
    materialIds: string[];
    readAt: string;
    figures: FigurePage[];
  },
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run);
  if (!session) return;
  // A step that runs twice finds the task already there.
  const given = await lastTask(admin, session);
  const isGiven =
    given?.text === task.text &&
    given.answer === null &&
    given.given_up_at === null;
  if (!isGiven) {
    const { error } = await admin.from("tasks").insert({
      course_id: session.courseId,
      owner: session.owner,
      topic: session.topic,
      kind: session.step === "try" ? "try" : "practise",
      text: task.text,
      source: task.source || null,
      material_ids: task.materialIds,
      figures: task.figures,
      solution: task.solution,
      // An exam kept while this was made counts as kept after it.
      created_at: task.readAt,
    });
    if (error) failed("Storing the task", error);
  }
  await noteEarlierHelp(admin, session, task.readAt);
  // Its Material may have got a new version while it was made.
  const { map } = await readCourseFiles(admin, session.courseId);
  await moveTasks(admin, courseOf(session), map?.moves);
  await loadTopic(admin, run, done);
  await recordEvent(admin, {
    ...eventOf(session),
    type: "task_given",
    // Never the solution: the Student may read their events.
    data: { topic: session.topic, text: task.text, source: task.source },
  });
}

export type AnsweredTask = Pick<
  TopicTaskRow,
  "id" | "kind" | "text" | "solution" | "earlier" | "figures"
> & { answer: string };

/** The answer that waits for its verdict. */
export async function loadAnswer(run: Turn): Promise<AnsweredTask | null> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run, {
    progress: "Checking your answer",
  });
  const course = session && (await loadCourse(admin, session));
  const task = course && (await lastTask(admin, session, course));
  return task?.answer ? { ...task, answer: task.answer } : null;
}

export type Verdict = {
  verdict: "correct" | "wrong" | "unclear";
  mistake: string;
  feedback: string;
};

/** What comes after a verdict. */
export type AfterVerdict = "chapter" | "next task" | "nothing";

/**
 * Stores the verdict. An answer that could not be judged for sure counts as
 * not solved.
 *
 * - A right answer finishes the topic, unless the Student had help.
 * - After any other answer to the first try, the same turn goes on with the
 *   chapter.
 * - A later task stays open after it, so that they can try again. What they
 *   read about a wrong answer counts as help.
 * - An explanation stays open until it is right or was the last one, and then
 *   the same turn goes on with a new task. One that is right finishes a topic
 *   that only introduces a field.
 */
export async function storeVerdict(
  run: Turn,
  taskId: string,
  { verdict, mistake, feedback }: Verdict,
): Promise<AfterVerdict> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run);
  const task = session && (await lastTask(admin, session));
  if (!session || task?.id !== taskId) return "nothing";
  const { kind, answer, earlier } = task;
  // A step that runs twice finds the task open again already.
  const isStored = answer === null;
  const answered = earlier.length + (isStored ? 0 : 1);
  const staysOpen =
    verdict !== "correct" &&
    (kind === "practise" ||
      (kind === "explain" && answered < MAX_EXPLANATIONS));
  const helped = task.helped || (kind === "practise" && verdict === "wrong");
  if (!isStored) {
    const { error } = await admin
      .from("tasks")
      .update({
        mistake: mistake || null,
        helped,
        ...(staysOpen
          ? {
              answer: null,
              answered_at: null,
              earlier: [
                ...earlier,
                { answer, verdict, feedback } satisfies EarlierAnswer,
              ],
            }
          : { verdict, feedback }),
      })
      .eq("id", taskId)
      .eq("owner", session.owner);
    if (error) failed("Storing the verdict", error);
  }
  const isRight = verdict === "correct";
  const isFinished =
    isRight &&
    (kind === "explain"
      ? await isOverview(admin, session)
      : !helped || (await hasExplainedOverview(admin, session)));
  const after: AfterVerdict =
    staysOpen || isFinished
      ? "nothing"
      : kind === "explain"
        ? // The Student may have left the topic meanwhile.
          session.step === "read"
          ? "nothing"
          : "next task"
        : verdict === "correct"
          ? "nothing"
          : "chapter";
  await loadTopic(
    admin,
    run,
    after === "next task"
      ? { step: "practise" }
      : after === "chapter"
        ? { step: "chapter" }
        : isFinished
          ? { ...done, step: "solved" }
          : staysOpen || kind === "explain"
            ? done
            : { ...done, step: "helped" },
  );
  await recordEvent(admin, {
    ...eventOf(session),
    type: "answer_checked",
    // Nor the mistake, which can give it away.
    data: {
      topic: session.topic,
      kind,
      verdict,
      feedback,
      helped,
      finished: isFinished,
    },
  });
  return after;
}
