import type { RewriteWish } from "@/features/chapters/ai/chapter";
import {
  checkChapter,
  endChapter,
  fixChapter,
  writeChapterText,
} from "@/features/chapters/workflows/chapter-steps";

/** How often a fix runs again when the chapter changed meanwhile. */
const MAX_FIX_RUNS = 3;

/**
 * Writes a chapter, checks it once and fixes it once (#626): `chapter`
 * writes the text while the page shows it, `check` and the form check find
 * mistakes, and `fix` corrects the paragraphs they name. Nothing wrong
 * skips the fix. With a `wish`, it writes the whole chapter again, shorter
 * or in more detail, and the text before stays for Undo. A chapter that
 * changed during the fix is fixed on its new version. A step that fails
 * for good fails an unwritten chapter and leaves a written one readable as
 * `unchecked`.
 */
export async function writeChapter(
  chapterId: string,
  wish?: RewriteWish,
): Promise<void> {
  "use workflow";
  try {
    if ((await writeChapterText(chapterId, wish)) !== "checking") return;
    const checked = await checkChapter(chapterId);
    if (checked === "done") return;
    for (let run = 0; run < MAX_FIX_RUNS; run += 1) {
      if ((await fixChapter(chapterId, checked.mistakes)) === "done") return;
    }
    await endChapter(chapterId);
  } catch (error) {
    console.error("Writing the chapter failed:", error);
    await endChapter(chapterId);
  }
}
