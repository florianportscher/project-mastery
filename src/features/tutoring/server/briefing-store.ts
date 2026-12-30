import "server-only";
import {
  isBefore,
  replyCutoff,
  withoutFailure,
} from "@/features/tutoring/domain/session";
import { chatSchema } from "@/features/tutoring/schemas";
import type { ChatEntry } from "@/features/tutoring/types";
import type { Json } from "@/lib/supabase/database.types";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/** A turn whose reply has to be started. */
export type StartedTurn = {
  sessionId: string;
  turn: number;
  /** What the Student sees so far. */
  chat?: ChatEntry[];
};

/**
 * Begins the next turn of the Course's briefing, with a message or, to try a
 * failed reply again, without one. "busy" while a reply is on its way; null
 * when there is no briefing. Of two messages at once only one finds the turn
 * it read, so none is written over the other.
 */
export async function continueBriefing(
  supabase: Supabase,
  courseId: string,
  {
    message: next,
    visible = false,
  }: {
    /** With what was said before, for one that depends on it. */
    message?: string | ((wasSaid: (text: string) => boolean) => string);
    visible?: boolean;
  },
): Promise<StartedTurn | "busy" | null> {
  const { data, error } = await supabase
    .from("sessions")
    .select("id, turn, working, heartbeat_at, messages, chat")
    .eq("course_id", courseId)
    .eq("kind", "briefing")
    .maybeSingle();
  if (error) failed("Loading the briefing", error);
  if (!data) return null;
  if (data.working && !isBefore(data.heartbeat_at, replyCutoff())) {
    return "busy";
  }
  const messages = data.messages as Json[];
  const said = JSON.stringify(messages);
  const message =
    typeof next === "function"
      ? next((text) => said.includes(JSON.stringify(text).slice(1, -1)))
      : next;
  const turn = data.turn + 1;
  const chat: ChatEntry[] = [
    ...withoutFailure(chatSchema.parse(data.chat)),
    ...(message && visible
      ? [{ from: "student" as const, text: message }]
      : []),
  ];
  const claimed = await supabase
    .from("sessions")
    .update({
      turn,
      working: true,
      heartbeat_at: new Date().toISOString(),
      chat,
      ...(message && {
        messages: [...messages, { role: "user", content: message }],
      }),
    })
    .eq("id", data.id)
    .eq("turn", data.turn)
    .select("id");
  if (claimed.error) failed("Sending the message", claimed.error);
  return claimed.data.length > 0 ? { sessionId: data.id, turn, chat } : "busy";
}
