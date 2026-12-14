import { sleep } from "workflow";
import { createAdminClient } from "@/lib/supabase/admin";
import { MATERIALS_BUCKET } from "@/lib/supabase/buckets";
import { failed } from "@/lib/supabase/failed";

/** A photo of an answer goes at the latest after this many days. */
const PHOTO_DAYS = 7;

/**
 * Deletes the photos still left on an answer a week after they were sent:
 * a session that is never finished, or a Mock exam whose feedback never
 * comes, would keep them for good.
 */
export async function expirePhotos(answerId: string): Promise<void> {
  "use workflow";
  await sleep(`${PHOTO_DAYS}d`);
  await removePhotos(answerId);
}

async function removePhotos(answerId: string): Promise<void> {
  "use step";
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("answers")
    .select("photos")
    .eq("id", answerId)
    .maybeSingle();
  if (error) failed("Loading the answer's photos", error);
  const paths = Array.isArray(data?.photos)
    ? data.photos.filter((p): p is string => typeof p === "string")
    : [];
  if (paths.length === 0) return;
  const removed = await supabase.storage.from(MATERIALS_BUCKET).remove(paths);
  if (removed.error) failed("Deleting the photos", removed.error);
  const cleared = await supabase
    .from("answers")
    .update({ photos: [] })
    .eq("id", answerId);
  if (cleared.error) failed("Clearing the photos", cleared.error);
}
