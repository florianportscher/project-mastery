import "server-only";
import { start } from "workflow/api";
import { loadChapter } from "@/features/chapters/workflows/chapter-input";
import { writeChapter } from "@/features/chapters/workflows/write-chapter";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/**
 * Stores a chapter of the Student's Course that teaches `kcIds`, in this
 * order, and starts writing it. `supabase` is the Student's session client,
 * so Row Level Security checks the Course and the KCs, or a workflow's admin
 * client with the `owner`. A chapter whose
 * workflow cannot start is failed, so the page offers Try again. Returns
 * the chapter's id. `onStored` runs once the chapter and its KCs are stored
 * and before its workflow starts, so the caller can link it to what the
 * workflow reads about it.
 */
export async function startChapter(
  supabase: Supabase,
  courseId: string,
  kcIds: readonly string[],
  onStored?: (chapterId: string) => Promise<void>,
  /** The Student, on the admin client of a workflow. */
  owner?: string,
): Promise<string> {
  const chapter = await supabase
    .from("chapters")
    .insert({ course_id: courseId, ...(owner && { owner }) })
    .select("id")
    .single();
  if (chapter.error) failed("Storing the chapter", chapter.error);
  const id = chapter.data.id;
  const links = await supabase.from("chapter_kcs").insert(
    kcIds.map((kcId, position) => ({
      chapter_id: id,
      course_id: courseId,
      kc_id: kcId,
      ...(owner && { owner }),
      position,
    })),
  );
  if (links.error) failed("Storing the chapter's KCs", links.error);
  await onStored?.(id);
  try {
    await start(writeChapter, [id]);
  } catch (error) {
    console.error("Starting to write the chapter failed:", error);
    const { error: updateError } = await supabase
      .from("chapters")
      .update({ status: "failed" })
      .eq("id", id);
    if (updateError) console.error("Failing the chapter failed:", updateError);
  }
  return id;
}

/**
 * Writes a failed chapter again from its start: Try again. False when the
 * chapter is not failed, or changed meanwhile.
 */
export async function retryChapter(
  supabase: Supabase,
  chapterId: string,
): Promise<boolean> {
  const chapter = await loadChapter(supabase, chapterId);
  if (chapter?.status !== "failed") return false;
  const { data, error } = await supabase
    .from("chapters")
    .update({
      text: "",
      question: null,
      reply: null,
      version: chapter.version + 1,
      status: "writing",
      updated_at: new Date().toISOString(),
    })
    .eq("id", chapterId)
    .eq("version", chapter.version)
    .select("id");
  if (error) failed("Starting to write the chapter again", error);
  if (data.length === 0) return false;
  try {
    await start(writeChapter, [chapterId]);
  } catch (error) {
    console.error("Starting to write the chapter again failed:", error);
    const { error: updateError } = await supabase
      .from("chapters")
      .update({ status: "failed" })
      .eq("id", chapterId);
    if (updateError) console.error("Failing the chapter failed:", updateError);
  }
  return true;
}
