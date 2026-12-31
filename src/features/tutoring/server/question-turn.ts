import "server-only";
import { revalidatePath } from "next/cache";
import { failStart, startTurn } from "@/features/tutoring/server/briefing-turn";
import { readCourseFiles } from "@/features/tutoring/server/course-files";
import {
  nextQuestion,
  noteHelp,
} from "@/features/tutoring/server/question-store";
import { answerQuestion } from "@/features/tutoring/workflows/answer-question";
import { recordEvent } from "@/features/tracking/server";
import type { Supabase } from "@/lib/supabase/types";
import type { ActionResult } from "@/lib/validation/action";

/** Starts the reply to a question or, without a text, to the last one again. */
export async function goOnWithQuestion(
  supabase: Supabase,
  topic: { courseId: string; topicId: string },
  text?: string,
): Promise<ActionResult> {
  const { courseId, topicId } = topic;
  const { map } = await readCourseFiles(supabase, courseId);
  if (!map?.topics.some(({ id }) => id === topicId)) {
    return { ok: false, message: "This topic does not exist." };
  }
  const turn = await nextQuestion(supabase, topic, text);
  if (turn === "busy" && text) {
    return { ok: false, message: "Your tutor is still replying." };
  }
  if (turn === "busy" || !turn) {
    revalidatePath("/", "layout");
    return { ok: true, data: undefined };
  }
  try {
    await noteHelp(supabase, topic);
  } catch (error) {
    // Without the note the reply must not come.
    await failStart(supabase, turn);
    throw error;
  }
  await recordEvent(supabase, {
    type: text ? "message_sent" : "reply_requested",
    courseId,
    run: { kind: "question", id: turn.sessionId },
    data: { topic: topicId, ...(text && { text }) },
  });
  await startTurn(supabase, turn, answerQuestion);
  return { ok: true, data: undefined };
}
