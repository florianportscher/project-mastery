import "server-only";
import { revalidatePath } from "next/cache";
import { start } from "workflow/api";
import type { Plan } from "@/features/tutoring/domain/plan";
import { replyStopped } from "@/features/tutoring/domain/session";
import type { StartedTurn } from "@/features/tutoring/server/briefing-store";
import { PLAN_FILE } from "@/features/tutoring/server/course-files";
import { tutorTurn } from "@/features/tutoring/workflows/tutor-turn";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/** What the Server Actions of a conversation start and store. */

/** Starts the reply; one that cannot start shows as failed at once. */
export async function startTurn(
  supabase: Supabase,
  turn: StartedTurn,
  reply: typeof tutorTurn = tutorTurn,
): Promise<void> {
  try {
    await start(reply, [turn.sessionId, turn.turn]);
  } catch (error) {
    console.error("Starting the tutor's reply failed:", error);
    await failStart(supabase, turn);
  }
  revalidatePath("/", "layout");
}

/** Shows a reply as failed that never started. */
export async function failStart(
  supabase: Supabase,
  { sessionId, turn, chat = [] }: StartedTurn,
): Promise<void> {
  const { error } = await supabase
    .from("sessions")
    .update({ working: false, chat: [...chat, replyStopped] })
    .eq("id", sessionId)
    .eq("turn", turn);
  if (error) failed("Recording the failed start", error);
}

export async function markPlan(
  supabase: Supabase,
  courseId: string,
  plan: Plan,
  confirmed: boolean,
): Promise<void> {
  const { error } = await supabase
    .from("course_files")
    .update({ content: JSON.stringify({ ...plan, confirmed }, null, 1) })
    .eq("course_id", courseId)
    .eq("name", PLAN_FILE);
  if (error) failed("Marking the plan", error);
}
