import "server-only";
import { chapterFile } from "@/features/tutoring/domain/chapter";
import { isTaught } from "@/features/tutoring/domain/course-map";
import { isOpenTask } from "@/features/tutoring/domain/session";
import {
  readCourseFiles,
  readFiles,
} from "@/features/tutoring/server/course-files";
import { hasExplainedOverview } from "@/features/tutoring/server/explained-overview";
import { getTasks } from "@/features/tutoring/server/topic";
import type { TaskView } from "@/features/tutoring/types";
import {
  changedMeanwhile,
  goOnWithTopic,
  noteInTopic,
  nothingToTeach,
  topicNotFound,
  type TopicInput,
} from "@/features/tutoring/server/topic-turn";
import { UNIQUE_VIOLATION } from "@/lib/supabase/error-codes";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";
import type { ActionResult } from "@/lib/validation/action";

/** What the Server Actions do with the tasks and explanations of a topic. */

const done = { ok: true, data: undefined } as const;

/** The last task as the Student sees it under the plan of now. */
async function lastTask(supabase: Supabase, { courseId, topicId }: TopicInput) {
  const files = await readCourseFiles(supabase, courseId);
  const tasks = await getTasks(supabase, courseId, topicId, files);
  return tasks.at(-1) ?? null;
}

/** Changes a task as long as it is open; false when it is open no more. */
async function changeOpenTask(
  supabase: Supabase,
  taskId: string,
  values: { given_up_at: string } | { answer: string; answered_at: string },
): Promise<boolean> {
  const { data, error } = await supabase
    .from("tasks")
    .update(values)
    .eq("id", taskId)
    .is("answer", null)
    .is("given_up_at", null)
    .select("id");
  if (error) failed("Changing the task", error);
  return data.length > 0;
}

/** Whether nothing the Student does can change how it went. */
const isOver = ({ verdict, isGivenUp }: TaskView) =>
  verdict !== null || isGivenUp;

/** Whether its answer still has to be judged. */
const isWaiting = (task: TaskView) => task.answer !== null && !isOver(task);

async function clearFailure(
  supabase: Supabase,
  { courseId, topicId }: TopicInput,
): Promise<void> {
  const { error } = await supabase
    .from("sessions")
    .update({ failure: null })
    .eq("course_id", courseId)
    .eq("kind", "topic")
    .eq("topic", topicId);
  if (error) failed("Clearing the failure", error);
}

const endTask = (supabase: Supabase, taskId: string) =>
  changeOpenTask(supabase, taskId, { given_up_at: new Date().toISOString() });

/** Hands in an answer or an explanation, which the tutor then judges. */
export const handInAnswer = (
  supabase: Supabase,
  topic: TopicInput,
  { taskId, answer }: { taskId: string; answer: string },
): Promise<ActionResult> =>
  goOnWithTopic(supabase, topic, async ({ step }) => {
    const task = await lastTask(supabase, topic);
    if (task?.id !== taskId || task.kind !== step || !isOpenTask(task)) {
      return changedMeanwhile;
    }
    return {
      job: { kind: "answer" },
      event: { type: "task_answered", data: { kind: task.kind, answer } },
      store: () =>
        changeOpenTask(supabase, taskId, {
          answer,
          answered_at: new Date().toISOString(),
        }),
    };
  });

/** Goes to the chapter without solving a task, or after having solved one. */
export const goToChapter = (
  supabase: Supabase,
  topic: TopicInput,
): Promise<ActionResult> =>
  goOnWithTopic(supabase, topic, async ({ step }) => {
    const name = chapterFile(topic.topicId);
    const files = await readFiles(supabase, topic.courseId, [name]);
    if (files[name] !== undefined) return changedMeanwhile;
    // A new task is solved or given up first: its step would be gone.
    const task = await lastTask(supabase, topic);
    if (task?.kind === "practise" && !isOver(task)) return changedMeanwhile;
    return {
      job: { kind: "chapter" },
      // A topic that is solved stays so.
      step: step === "solved" ? undefined : "chapter",
      event: { type: step === "try" ? "try_skipped" : "chapter_requested" },
    };
  });

/** Does the work again that failed or died. */
export const retryWork = (
  supabase: Supabase,
  topic: TopicInput,
): Promise<ActionResult> =>
  goOnWithTopic(supabase, topic, async ({ step }) => {
    const event = { type: "topic_retried" } as const;
    if (step === "try" || step === "explain" || step === "practise") {
      const task = await lastTask(supabase, topic);
      if (task?.kind !== step) {
        // Only a Student begins to explain, and no model prepares it.
        return step === "explain"
          ? changedMeanwhile
          : { job: { kind: "task" }, event };
      }
      if (isWaiting(task)) return { job: { kind: "answer" }, event };
      // What failed was finding the one after it.
      if (isOver(task)) return { job: { kind: "task" }, event };
      return done;
    }
    const name = chapterFile(topic.topicId);
    const files = await readFiles(supabase, topic.courseId, [name]);
    if (files[name] === undefined) return { job: { kind: "chapter" }, event };
    // Only a note on a passage can have failed. The Student sends it again.
    await clearFailure(supabase, topic);
    return done;
  });

/**
 * Lets the Student explain the topic from memory. Its question needs no model,
 * so nobody waits for it.
 */
export async function explain(
  supabase: Supabase,
  topic: TopicInput,
): Promise<ActionResult> {
  const { courseId, topicId } = topic;
  const { map } = await readCourseFiles(supabase, courseId);
  const found = map?.topics.find(({ id }) => id === topicId);
  if (!found) return topicNotFound;
  // Nothing is left to judge it by.
  if (!isTaught(found)) return { ok: false, message: nothingToTeach };
  const begun = await noteInTopic(
    supabase,
    topic,
    { step: "explain" },
    { type: "explanation_begun", from: ["chapter", "read", "helped"] },
    async () => {
      const last = await lastTask(supabase, topic);
      if (last?.kind === "explain" && isOpenTask(last)) return;
      const { error } = await supabase.from("tasks").insert({
        course_id: courseId,
        topic: topicId,
        kind: "explain",
        text: found.question,
      });
      // Of two presses at once, the other one began it.
      if (error && error.code !== UNIQUE_VIOLATION) {
        failed("Beginning to explain", error);
      }
    },
  );
  return begun ? done : changedMeanwhile;
}

/**
 * Finds a new task: instead of explaining, after one that was solved with help
 * or given up, or in a topic that was left. One that is still open is gone on
 * with, and one whose answer was never judged is judged now. A topic that was
 * finished by explaining it can have one too, and stays finished.
 */
export async function nextTask(
  supabase: Supabase,
  topic: TopicInput,
  owner: string,
): Promise<ActionResult> {
  const task = await lastTask(supabase, topic);
  const isOpen = task !== null && isOpenTask(task);
  if (isOpen && task.kind === "practise") {
    await noteInTopic(
      supabase,
      topic,
      { step: "practise" },
      { type: "task_requested", from: ["read", "solved"] },
    );
    return done;
  }
  return goOnWithTopic(supabase, topic, async ({ step }) => {
    const canAsk =
      ["explain", "practise", "read", "helped"].includes(step) ||
      (step === "solved" && (await isExplained(supabase, topic, owner)));
    if (!canAsk) return changedMeanwhile;
    if (task?.kind === "practise" && isWaiting(task)) {
      return {
        job: { kind: "answer" },
        step: "practise",
        event: { type: "task_requested" },
      };
    }
    const isSkipped = isOpen && task.kind === "explain";
    return {
      job: { kind: "task" },
      step: "practise",
      event: { type: isSkipped ? "explanation_skipped" : "task_requested" },
      ...(isSkipped && { store: () => endTask(supabase, task.id) }),
    };
  });
}

const isExplained = (
  supabase: Supabase,
  { courseId, topicId }: TopicInput,
  owner: string,
) => hasExplainedOverview(supabase, { courseId, topic: topicId, owner });

/** Leaves the topic for now, or for good when explaining it finished it. */
export async function leave(
  supabase: Supabase,
  topic: TopicInput,
  owner: string,
): Promise<void> {
  const step = (await isExplained(supabase, topic, owner)) ? "solved" : "read";
  await noteInTopic(
    supabase,
    topic,
    { step },
    { type: "topic_left", from: ["chapter", "explain", "practise"] },
  );
}

/** Ends a task that the Student can't solve, which shows its solution. */
export async function giveUp(
  supabase: Supabase,
  topic: TopicInput,
  taskId: string,
): Promise<ActionResult> {
  const task = await lastTask(supabase, topic);
  // The first try leads to the chapter instead.
  const isMine = task?.id === taskId && task.kind === "practise";
  if (!isMine || !(await endTask(supabase, taskId))) return changedMeanwhile;
  await noteInTopic(supabase, topic, null, { type: "task_given_up" });
  return done;
}
