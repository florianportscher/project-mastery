import "server-only";
import type { Run } from "@/lib/run";
import type { Json } from "@/lib/supabase/database.types";
import type { AdminSupabase, Supabase } from "@/lib/supabase/types";

/** What a Student did, then what the code did or decided. */
type EventType =
  | "course_created"
  | "course_renamed"
  | "course_deleted"
  | "material_uploaded"
  | "material_renamed"
  | "material_moved"
  | "material_opened"
  | "material_deleted"
  | "parse_requested"
  | "preparation_requested"
  | "briefing_opened"
  | "message_sent"
  | "reply_requested"
  | "plan_confirmed"
  | "topic_opened"
  | "task_answered"
  | "try_skipped"
  | "chapter_requested"
  | "passage_marked"
  | "chapter_read"
  | "topic_retried"
  | "topics_change_requested"
  | "new_material_seen"
  | "explanation_begun"
  | "explanation_skipped"
  | "chapter_reopened"
  | "task_requested"
  | "task_given_up"
  | "topic_left"
  | "parse_started"
  | "pages_read"
  | "parse_finished"
  | "parse_failed"
  | "preparation_started"
  | "answer_reused"
  | "preparation_finished"
  | "preparation_failed"
  | "tutor_replied"
  | "reply_failed"
  | "plan_saved"
  | "task_given"
  | "answer_checked"
  | "chapter_written"
  | "passage_answered"
  | "topic_failed";

type TrackedEvent = {
  type: EventType;
  courseId?: string;
  /** The Material it is about. The event is deleted with it. */
  materialId?: string;
  /** The piece of work it belongs to, as in the records of AI calls. */
  run?: Run;
  data?: { [key: string]: Json | undefined };
};

/**
 * Adds one event to the record of what happened (ADR 0012), for the
 * signed-in Student or, in a workflow, for `studentId`. Call it after the
 * thing has happened. It never throws: the Student's work goes on without
 * the record. A step that runs twice records its events twice.
 */
export async function recordEvent(
  ...[supabase, event]:
    | [Supabase, TrackedEvent]
    | [AdminSupabase, TrackedEvent & { studentId: string }]
): Promise<void> {
  const { error } = await supabase.from("events").insert({
    ...("studentId" in event && { owner: event.studentId }),
    type: event.type,
    course_id: event.courseId,
    material_id: event.materialId,
    run_kind: event.run?.kind,
    run_id: event.run?.id,
    data: event.data ?? {},
  });
  if (error) console.error(`Recording the event ${event.type} failed:`, error);
}
