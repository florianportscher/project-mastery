import "server-only";
import { isBefore, replyCutoff } from "@/features/tutoring/domain/session";
import type { TopicSession } from "@/features/tutoring/workflows/topic-loading";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/**
 * A question that the tutor answers right now, or has answered since it began
 * to look for the task, counts as help like one asked later. It looks after
 * the task is stored, so none falls between this and `noteHelp`.
 */
export async function noteEarlierHelp(
  admin: AdminSupabase,
  { courseId, owner, topic }: TopicSession,
  since: string,
): Promise<void> {
  const asked = await admin
    .from("sessions")
    .select("working, heartbeat_at")
    .eq("course_id", courseId)
    .eq("owner", owner)
    .eq("kind", "question")
    .eq("topic", topic)
    .maybeSingle();
  if (asked.error) failed("Loading the questions", asked.error);
  if (!asked.data) return;
  const { working, heartbeat_at } = asked.data;
  const isReplying = working && !isBefore(heartbeat_at, replyCutoff());
  if (!isReplying && isBefore(heartbeat_at, since)) return;
  const { error } = await admin
    .from("tasks")
    .update({ helped: true })
    .eq("course_id", courseId)
    .eq("owner", owner)
    .eq("topic", topic)
    .is("answer", null);
  if (error) failed("Noting the help", error);
}
