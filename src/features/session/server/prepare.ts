import "server-only";
import { start } from "workflow/api";
import type { NextStep } from "@/features/session/domain/next-step";
import { prepareSession } from "@/features/session/workflows/prepare-session";
import type { Supabase } from "@/lib/supabase/types";

/**
 * Starts preparing what the next steps of a Course's open session need,
 * unless nothing is missing or a preparation already runs. When the step
 * is a failed preparation it starts again only on Try again (`retry`); a
 * failure on a later step's need is tried again by itself. On the
 * Student's session client: `queue_session_preparation` lets one of two
 * concurrent calls through. True when it started one.
 */
export async function preparePending(
  supabase: Supabase,
  courseId: string,
  today: string,
  next: NextStep,
  retry = false,
): Promise<boolean> {
  if (next.needs.length === 0) return false;
  if (next.step.kind === "failed" && !retry) return false;
  const queued = await supabase.rpc("queue_session_preparation", {
    course_id: courseId,
  });
  if (queued.error) {
    console.error("Queueing the preparation failed:", queued.error);
    return false;
  }
  if (!queued.data) return false;
  try {
    await start(prepareSession, [{ courseId, today }]);
    return true;
  } catch (error) {
    console.error("Starting the preparation failed:", error);
    const { error: recordError } = await supabase.rpc(
      "record_session_preparation_start_failure",
      { course_id: courseId },
    );
    if (recordError)
      console.error("Failing the preparation failed:", recordError);
    return false;
  }
}
