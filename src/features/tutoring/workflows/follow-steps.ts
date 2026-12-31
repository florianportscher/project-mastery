import "server-only";
import type { SourceDocument } from "@/features/tutoring/domain/course-map";
import {
  claimPreparation,
  getPreparation,
  isBeingRead,
} from "@/features/tutoring/server/preparation-store";
import { createAdminClient } from "@/lib/supabase/admin";
import { failed } from "@/lib/supabase/failed";

/** The steps of `follow-material.ts`, on the admin client. */

/** The Material once it is read; null when it is gone or can't be read. */
export async function whenRead(
  courseId: string,
  materialId: string,
): Promise<SourceDocument | "reading" | null> {
  "use step";
  const { data, error } = await createAdminClient()
    .from("materials")
    .select("name, parse_status, parse_start_failed, heartbeat_at")
    .eq("id", materialId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (error) failed("Loading the Material", error);
  if (!data) return null;
  if (isBeingRead(data)) return "reading";
  // Its number is another one in the preparation; no call is sent it.
  return data.parse_status === "parsed"
    ? { id: "D1", materialId, name: data.name }
    : null;
}

const LOOK_AGAIN_MS = 5_000;

/** The attempt to prepare the Course with, or how long to wait for it. */
export async function nextStart(
  courseId: string,
): Promise<"never" | { waitMs: number } | { attempt: number }> {
  "use step";
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("courses")
    .select("owner")
    .eq("id", courseId)
    .maybeSingle();
  if (error) failed("Loading the Course", error);
  if (!data) return "never";
  const { start, preparation } = await getPreparation(admin, courseId);
  if (start === "never") return "never";
  if (start === "reading") return { waitMs: LOOK_AGAIN_MS };
  const waitMs = Date.parse(start.at) - Date.now();
  if (waitMs > 0) return { waitMs };
  const attempt = await claimPreparation(admin, courseId, {
    byItself: {
      owner: data.owner,
      seen: preparation?.heartbeat_at ?? null,
    },
  });
  // Something happened in between, so it looks again at what that was.
  return attempt === null ? { waitMs: LOOK_AGAIN_MS } : { attempt };
}
