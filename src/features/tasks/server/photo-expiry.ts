import "server-only";
import { start } from "workflow/api";
import { expirePhotos } from "@/features/tasks/workflows/photo-expiry";

/** Starts the deletion of an answer's photos a week from now. */
export async function schedulePhotoExpiry(
  answerId: string,
  photos: readonly string[],
): Promise<void> {
  if (photos.length === 0) return;
  try {
    await start(expirePhotos, [answerId]);
  } catch (error) {
    console.error("Starting the photos' deletion failed:", error);
  }
}
