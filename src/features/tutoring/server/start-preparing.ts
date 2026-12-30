import "server-only";
import { start } from "workflow/api";
import { followCourse } from "@/features/tutoring/workflows/follow-material";
import type { Change } from "@/features/tutoring/workflows/map-steps";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/**
 * Starts the work that an attempt was claimed for. One that can't start shows
 * as failed at once; after a change, the topics are as good as before.
 */
export async function startPreparing(
  supabase: Supabase,
  courseId: string,
  attempt: number,
  change?: Change,
): Promise<void> {
  try {
    await start(
      followCourse,
      change ? [courseId, attempt, change] : [courseId, attempt],
    );
  } catch (error) {
    console.error("Starting the preparation failed:", error);
    const undone = await supabase
      .from("preparations")
      .update({
        status: change ? "ready" : "failed",
        failure: change
          ? "The topics could not be changed. Try again."
          : "The preparation could not start. Try again.",
      })
      .eq("course_id", courseId)
      .eq("attempt", attempt);
    if (undone.error) failed("Recording the failed start", undone.error);
  }
}
