import "server-only";
import { isParseRunning } from "@/features/ingestion";
import { withLease } from "@/features/ingestion/server";
import {
  automaticStart,
  isBefore,
  preparationCutoff,
} from "@/features/tutoring/domain/session";
import { readCourseFiles } from "@/features/tutoring/server/course-files";
import { UNIQUE_VIOLATION } from "@/lib/supabase/error-codes";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/**
 * The state of a Course's preparation. The page and the workflows share it:
 * the page on the Student's client, a workflow on the admin client.
 */

async function loadPreparation(supabase: Supabase, courseId: string) {
  const { data, error } = await supabase
    .from("preparations")
    .select("status, progress, failure, attempt, heartbeat_at")
    .eq("course_id", courseId)
    .maybeSingle();
  if (error) failed("Loading the preparation", error);
  return data;
}

/** A Course's preparation, and when it starts by itself. */
export async function getPreparation(supabase: Supabase, courseId: string) {
  const [preparation, materials] = await Promise.all([
    loadPreparation(supabase, courseId),
    supabase
      .from("materials")
      .select("parse_status, parse_start_failed, heartbeat_at")
      .eq("course_id", courseId),
  ]);
  if (materials.error) failed("Loading the Materials", materials.error);
  const start = automaticStart(
    materials.data.map((row) => ({
      isRead: row.parse_status === "parsed",
      isBeingRead: isBeingRead(row),
      heartbeatAt: row.heartbeat_at,
    })),
    preparation,
  );
  return { preparation, start };
}

export const isBeingRead = (row: {
  parse_status: string;
  parse_start_failed: boolean;
  heartbeat_at: string;
}) =>
  isParseRunning(
    withLease(
      {
        status: row.parse_status as Parameters<typeof withLease>[0]["status"],
        startFailed: row.parse_start_failed,
        failure: null,
      },
      row.heartbeat_at,
    ),
  );

/**
 * The number of the attempt that may start now, or null when none may: one is
 * running or ready. `owner` is given by a workflow, which has no signed-in
 * Student.
 */
export async function claimPreparation(
  supabase: Supabase,
  courseId: string,
  owner?: string,
): Promise<number | null> {
  const first = await supabase
    .from("preparations")
    .insert({ course_id: courseId, ...(owner && { owner }) });
  if (!first.error) return 1;
  if (first.error.code !== UNIQUE_VIOLATION) {
    failed("Starting the preparation", first.error);
  }
  const data = await loadPreparation(supabase, courseId);
  if (!data) return null;
  const died =
    data.status === "running" &&
    isBefore(data.heartbeat_at, preparationCutoff());
  if (data.status === "running" && !died) return null;
  if (data.status === "ready") {
    // Ready, but stored by a version of the app that this one can't read.
    const { map } = await readCourseFiles(supabase, courseId);
    if (map) return null;
  }
  // Of two starts at once only one finds the attempt it read.
  const attempt = data.attempt + 1;
  const claimed = await supabase
    .from("preparations")
    .update({
      status: "running",
      progress: null,
      failure: null,
      attempt,
      heartbeat_at: new Date().toISOString(),
    })
    .eq("course_id", courseId)
    .eq("attempt", data.attempt)
    .select("attempt");
  if (claimed.error) failed("Starting the preparation", claimed.error);
  return claimed.data.length > 0 ? attempt : null;
}

/** Keeps the preparation from starting by itself until a later file is read. */
export async function holdPreparation(
  supabase: Supabase,
  courseId: string,
): Promise<void> {
  const first = await supabase
    .from("preparations")
    .insert({ course_id: courseId });
  if (first.error && first.error.code !== UNIQUE_VIOLATION) {
    failed("Holding the preparation", first.error);
  }
  const { error } = await supabase
    .from("preparations")
    .update({ status: "cleared", heartbeat_at: new Date().toISOString() })
    .eq("course_id", courseId)
    // A row that was just made says that it is running; one that really runs
    // or is ready stays as it is.
    .in("status", first.error ? ["cleared", "failed"] : ["running"]);
  if (error) failed("Holding the preparation", error);
}
