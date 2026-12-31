import "server-only";
import { revalidatePath } from "next/cache";
import { start } from "workflow/api";
import { isTaught } from "@/features/tutoring/domain/course-map";
import {
  isBefore,
  replyCutoff,
  topicStopped,
  type TopicStep,
} from "@/features/tutoring/domain/session";
import { readCourseFiles } from "@/features/tutoring/server/course-files";
import {
  learnTopic,
  type TopicJob,
} from "@/features/tutoring/workflows/learn-topic";
import { recordEvent } from "@/features/tracking/server";
import type { Json } from "@/lib/supabase/database.types";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";
import type { ActionResult } from "@/lib/validation/action";

/** How the Server Actions of a topic hand work to the tutor. */

export type TopicInput = { courseId: string; topicId: string };
type StudentEvent = {
  type: Parameters<typeof recordEvent>[1]["type"];
  data?: { [key: string]: Json };
};
type Move = {
  job: TopicJob;
  step?: TopicStep;
  event: StudentEvent;
  /** Stores what the Student sent, once the turn is theirs; false if it can't. */
  store?: () => Promise<boolean>;
};
/** What the Student acted on is no longer so. */
export const changedMeanwhile = {
  ok: false,
  message: "This page has changed meanwhile. Look at it again.",
} as const;

export const topicNotFound = {
  ok: false,
  message: "This topic does not exist.",
} as const;

export const nothingToTeach =
  "The pages of this topic are gone, so there is nothing to teach it from.";

type Decide = (session: {
  step: TopicStep;
}) => Promise<Move | ActionResult<undefined>>;

/**
 * Begins the next turn of a topic with what `decide` says. While the tutor
 * works, nothing else starts; of two presses at once only one finds the turn
 * it read.
 */
export async function goOnWithTopic(
  supabase: Supabase,
  { courseId, topicId }: TopicInput,
  decide: Decide,
): Promise<ActionResult> {
  const { data, error } = await supabase
    .from("sessions")
    .select("id, turn, step, working, heartbeat_at")
    .eq("course_id", courseId)
    .eq("kind", "topic")
    .eq("topic", topicId)
    .maybeSingle();
  if (error) failed("Loading the topic", error);
  if (!data) return topicNotFound;
  if (data.working && !isBefore(data.heartbeat_at, replyCutoff())) {
    return {
      ok: false,
      message: "Your tutor is still working on this topic.",
    };
  }
  const move = await decide({ step: data.step as TopicStep });
  if ("ok" in move) {
    revalidatePath("/", "layout");
    return move;
  }
  if (["task", "chapter"].includes(move.job.kind)) {
    const { map } = await readCourseFiles(supabase, courseId);
    const topic = map?.topics.find(({ id }) => id === topicId);
    if (topic && !isTaught(topic)) {
      return { ok: false, message: nothingToTeach };
    }
  }
  const turn = data.turn + 1;
  const claimed = await supabase
    .from("sessions")
    .update({
      turn,
      working: true,
      heartbeat_at: new Date().toISOString(),
      progress: null,
      failure: null,
      ...(move.step && { step: move.step }),
    })
    .eq("id", data.id)
    .eq("turn", data.turn)
    .select("id");
  if (claimed.error) failed("Going on with the topic", claimed.error);
  const isMine = claimed.data.length > 0;
  if (!isMine && move.store) {
    revalidatePath("/", "layout");
    return changedMeanwhile;
  }
  if (isMine && move.store) {
    let isStored = false;
    try {
      isStored = await move.store();
    } finally {
      if (!isStored) await release(supabase, data.id, turn);
    }
    if (!isStored) {
      revalidatePath("/", "layout");
      return changedMeanwhile;
    }
  }
  if (isMine) {
    await startTopicWork(
      supabase,
      { courseId, topicId, sessionId: data.id, turn },
      move.job,
      move.event,
    );
  }
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

/** Gives a turn back that no work was started for. */
async function release(
  supabase: Supabase,
  sessionId: string,
  turn: number,
): Promise<void> {
  const { error } = await supabase
    .from("sessions")
    .update({ working: false })
    .eq("id", sessionId)
    .eq("turn", turn);
  if (error) failed("Giving the turn back", error);
}

/** Records what the Student did and starts the work it asks for. */
export async function startTopicWork(
  supabase: Supabase,
  {
    courseId,
    topicId,
    sessionId,
    turn,
  }: TopicInput & { sessionId: string; turn: number },
  job: TopicJob,
  { type, data }: StudentEvent,
): Promise<void> {
  await recordEvent(supabase, {
    type,
    courseId,
    run: { kind: "topic", id: sessionId },
    data: { topic: topicId, ...data },
  });
  try {
    await start(learnTopic, [sessionId, turn, job]);
  } catch (error) {
    console.error("Starting the work on the topic failed:", error);
    const undone = await supabase
      .from("sessions")
      .update({ working: false, failure: topicStopped })
      .eq("id", sessionId)
      .eq("turn", turn);
    if (undone.error) failed("Recording the failed start", undone.error);
  }
  revalidatePath("/", "layout");
}

/**
 * Notes something about a topic that needs no work of the tutor, and changes
 * `values` with it, after `before`; false when the topic isn't begun or, with
 * `from`, is at none of these steps.
 */
export async function noteInTopic(
  supabase: Supabase,
  { courseId, topicId }: TopicInput,
  values: { step: TopicStep } | { materials_seen_at: string } | null,
  { type, from }: { type: StudentEvent["type"]; from?: TopicStep[] },
  before?: () => Promise<void>,
): Promise<boolean> {
  const found = await supabase
    .from("sessions")
    .select("id, step")
    .eq("course_id", courseId)
    .eq("kind", "topic")
    .eq("topic", topicId)
    .maybeSingle();
  if (found.error) failed("Loading the topic", found.error);
  const session = found.data;
  const isThere =
    session !== null && (!from || from.includes(session.step as TopicStep));
  if (isThere) {
    await before?.();
    if (values) {
      const { error } = await supabase
        .from("sessions")
        // What failed at one step says nothing about the next.
        .update({ ...values, ...("step" in values && { failure: null }) })
        .eq("id", session.id);
      if (error) failed("Noting it in the topic", error);
    }
    await recordEvent(supabase, {
      type,
      courseId,
      run: { kind: "topic", id: session.id },
      data: { topic: topicId },
    });
  }
  revalidatePath("/", "layout");
  return isThere;
}
