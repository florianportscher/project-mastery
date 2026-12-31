import "server-only";
import {
  isBefore,
  replyCutoff,
  withoutFailure,
} from "@/features/tutoring/domain/session";
import { chatSchema } from "@/features/tutoring/schemas";
import type { StartedTurn } from "@/features/tutoring/server/briefing-store";
import type { ChatEntry } from "@/features/tutoring/types";
import { UNIQUE_VIOLATION } from "@/lib/supabase/error-codes";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/**
 * Begins the next turn of the conversation about a topic, with a question or,
 * to try a failed reply again, without one. "busy" while a reply is on its
 * way; null when there is nothing to reply to.
 */
export async function nextQuestion(
  supabase: Supabase,
  { courseId, topicId }: { courseId: string; topicId: string },
  text?: string,
): Promise<StartedTurn | "busy" | null> {
  const asked: ChatEntry[] = text
    ? [{ from: "student", text, at: new Date().toISOString() }]
    : [];
  const { data, error } = await supabase
    .from("sessions")
    .select("id, turn, working, heartbeat_at, chat")
    .eq("course_id", courseId)
    .eq("kind", "question")
    .eq("topic", topicId)
    .maybeSingle();
  if (error) failed("Loading the conversation", error);
  if (!data) {
    if (!text) return null;
    const opened = await supabase
      .from("sessions")
      .insert({
        course_id: courseId,
        kind: "question",
        topic: topicId,
        chat: asked,
      })
      .select("id, turn")
      .single();
    // A second press, or another tab.
    if (opened.error?.code === UNIQUE_VIOLATION) return "busy";
    if (opened.error) failed("Opening the conversation", opened.error);
    return { sessionId: opened.data.id, turn: opened.data.turn, chat: asked };
  }
  if (data.working && !isBefore(data.heartbeat_at, replyCutoff())) {
    return "busy";
  }
  const chat = [...withoutFailure(chatSchema.parse(data.chat)), ...asked];
  // Nothing waits for a reply: another tab has asked again already.
  if (chat.at(-1)?.from !== "student") return null;
  const turn = data.turn + 1;
  const claimed = await supabase
    .from("sessions")
    .update({
      turn,
      working: true,
      heartbeat_at: new Date().toISOString(),
      chat,
    })
    .eq("id", data.id)
    .eq("turn", data.turn)
    .select("id");
  if (claimed.error) failed("Sending the question", claimed.error);
  return claimed.data.length > 0 ? { sessionId: data.id, turn, chat } : "busy";
}

/**
 * Notes that the Student asked, or opened the chapter, while a task of the
 * topic was open. Every question counts, so that no model has to judge what
 * was help.
 */
export async function noteHelp(
  supabase: Supabase,
  { courseId, topicId }: { courseId: string; topicId: string },
): Promise<void> {
  const { error } = await supabase
    .from("tasks")
    .update({ helped: true })
    .eq("course_id", courseId)
    .eq("topic", topicId)
    .is("answer", null)
    .is("given_up_at", null);
  if (error) failed("Noting the help", error);
}
