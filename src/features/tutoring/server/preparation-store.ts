import "server-only";
import { usedMaterials } from "@/features/courses/server";
import { isParseRunning } from "@/features/ingestion";
import { withLease } from "@/features/ingestion/server";
import { MAP_FILE } from "@/features/tutoring/domain/course-map";
import {
  automaticStart,
  isBefore,
  preparationCutoff,
  UPLOADING,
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
    .select("status, progress, failure, attempt, heartbeat_at, material_ids")
    .eq("course_id", courseId)
    .maybeSingle();
  if (error) failed("Loading the preparation", error);
  return data;
}

/**
 * A Course's preparation, when it starts by itself, whether there are topics
 * (`isPrepared`), and whether they are made from the Materials that are there
 * now (`isCurrent`).
 */
export async function getPreparation(supabase: Supabase, courseId: string) {
  const [preparation, materials, map] = await Promise.all([
    loadPreparation(supabase, courseId),
    supabase
      .from("materials")
      .select("id, replaces_id, parse_status, parse_start_failed, heartbeat_at")
      .eq("course_id", courseId),
    supabase
      .from("course_files")
      .select("name")
      .eq("course_id", courseId)
      .eq("name", MAP_FILE),
  ]);
  if (materials.error) failed("Loading the Materials", materials.error);
  if (map.error) failed("Looking for the topics", map.error);
  const rows = materials.data.map((row) => ({
    id: row.id,
    replaces: row.replaces_id,
    isRead: row.parse_status === "parsed",
    isBeingRead: isBeingRead(row),
    heartbeatAt: row.heartbeat_at,
  }));
  const isPrepared = map.data.length > 0;
  const known = preparation?.material_ids;
  const isCurrent =
    isPrepared &&
    (!known ||
      new Set(usedMaterials(rows).map(({ id }) => id)).symmetricDifference(
        new Set(known),
      ).size === 0);
  const start = automaticStart(rows, preparation, isCurrent);
  // Topics that this version of the app can't read are made anew, and the plan
  // with them, so that waits for the Student.
  const isUnreadable =
    typeof start === "object" &&
    preparation?.status === "ready" &&
    (await readCourseFiles(supabase, courseId)).map === null;
  return {
    preparation,
    start: isUnreadable ? ("never" as const) : start,
    isPrepared,
    isCurrent,
  };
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
 * running, or the topics are up to date. With `isChange`, it is for changing
 * topics that are. A workflow has no signed-in Student and names the `owner`,
 * and what it has `seen` of the preparation: whatever happened since then,
 * such as "Wait", counts more than its start.
 */
export async function claimPreparation(
  supabase: Supabase,
  courseId: string,
  {
    byItself,
    isChange = false,
  }: {
    byItself?: { owner: string; seen: string | null };
    isChange?: boolean;
  } = {},
): Promise<number | null> {
  if (!isChange) {
    const first = await supabase.from("preparations").insert({
      course_id: courseId,
      ...(byItself && { owner: byItself.owner }),
    });
    if (!first.error) return 1;
    if (first.error.code !== UNIQUE_VIOLATION) {
      failed("Starting the preparation", first.error);
    }
  }
  const { preparation: data, isCurrent } = await getPreparation(
    supabase,
    courseId,
  );
  if (!data || (byItself && byItself.seen !== data.heartbeat_at)) return null;
  const died =
    data.status === "running" &&
    isBefore(data.heartbeat_at, preparationCutoff());
  if (data.status === "running" && !died) return null;
  if (isChange && data.status !== "ready") return null;
  if (!isChange && data.status === "ready" && isCurrent) {
    // Ready, but stored by a version of the app that this one can't read.
    const { map } = await readCourseFiles(supabase, courseId);
    if (map) return null;
  }
  // Of two starts at once only one finds the attempt it read.
  const attempt = data.attempt + 1;
  const claim = supabase
    .from("preparations")
    .update({
      status: "running",
      progress: null,
      failure: null,
      attempt,
      heartbeat_at: new Date().toISOString(),
    })
    .eq("course_id", courseId)
    .eq("attempt", data.attempt);
  const claimed = await (
    byItself ? claim.eq("heartbeat_at", data.heartbeat_at) : claim
  ).select("attempt");
  if (claimed.error) failed("Starting the preparation", claimed.error);
  return claimed.data.length > 0 ? attempt : null;
}

/**
 * Notes that files are still on their way, which counts like one being read.
 * Where nothing would start by itself, such as after "Wait", nothing changes.
 */
export async function noteUploading(
  supabase: Supabase,
  courseId: string,
): Promise<void> {
  const { start } = await getPreparation(supabase, courseId);
  if (start !== "never") await holdPreparation(supabase, courseId, UPLOADING);
}

/**
 * Keeps the preparation from starting by itself until a later file is read.
 * Topics that are up to date stay so: there is nothing to hold.
 */
export async function holdPreparation(
  supabase: Supabase,
  courseId: string,
  progress: typeof UPLOADING | null = null,
): Promise<void> {
  const first = await supabase
    .from("preparations")
    .insert({ course_id: courseId });
  if (first.error && first.error.code !== UNIQUE_VIOLATION) {
    failed("Holding the preparation", first.error);
  }
  const { isCurrent } = await getPreparation(supabase, courseId);
  const { error } = await supabase
    .from("preparations")
    .update({
      status: "cleared",
      progress,
      heartbeat_at: new Date().toISOString(),
    })
    .eq("course_id", courseId)
    // A row that was just made says that it is running; one that really runs
    // stays as it is.
    .in(
      "status",
      first.error
        ? ["cleared", "failed", ...(isCurrent ? [] : ["ready"])]
        : ["running"],
    );
  if (error) failed("Holding the preparation", error);
}

/** Starts the countdown to an update of the topics: a file was deleted. */
export async function noteDeleted(
  supabase: Supabase,
  courseId: string,
): Promise<void> {
  const { error } = await supabase
    .from("preparations")
    .update({ heartbeat_at: new Date().toISOString() })
    .eq("course_id", courseId)
    .eq("status", "ready");
  if (error) failed("Noting the deleted file", error);
}
