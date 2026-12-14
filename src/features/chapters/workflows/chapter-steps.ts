import "server-only";
import {
  chapterSettings,
  pagesText,
  type RewriteWish,
} from "@/features/chapters/ai/chapter";
import {
  checkSchema,
  checkSettings,
  type CheckImage,
} from "@/features/chapters/ai/check";
import { fixSchema, fixSettings } from "@/features/chapters/ai/fix";
import { formFailures } from "@/features/chapters/domain/form-check";
import {
  numberedParagraphs,
  swapParagraphs,
} from "@/features/chapters/domain/paragraphs";
import {
  referencesIn,
  toShortReferences,
  toStoredReferences,
} from "@/features/chapters/domain/references";
import {
  callScope,
  loadChapter,
  loadChapterSources,
  type ChapterSources,
} from "@/features/chapters/workflows/chapter-input";
import { pageSource } from "@/features/ingestion/server";
import {
  meteredStream,
  meteredText,
  RATE_LIMITED_STEP_RETRIES,
} from "@/features/usage/server";
import { RetryableError } from "workflow";
import { paceCall } from "@/lib/ai/pacing";
import { createAdminClient } from "@/lib/supabase/admin";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/** Calls a Student doesn't wait for leave this many of each minute free. */
const LEFT_FREE = 2;

/** How often the text is stored while it is written. */
const STORE_EVERY_MS = 1000;

/** The most pages the check sees as images; the others go as text. */
const MAX_CHECK_IMAGES = 20;

type Status = "writing" | "checking" | "checked" | "unchecked" | "failed";

async function setStatus(
  supabase: AdminSupabase,
  chapterId: string,
  from: Status,
  to: Status,
  fields: { text?: string } = {},
): Promise<void> {
  const { error } = await supabase
    .from("chapters")
    .update({ ...fields, status: to, updated_at: new Date().toISOString() })
    .eq("id", chapterId)
    .eq("status", from);
  if (error) failed("Storing the chapter", error);
}

/** Whether the chapter's workflow goes on to its check. */
export type Written = "checking" | "done";

/**
 * Writes a `writing` chapter with the `chapter` call, storing the text
 * about once a second so the page shows it while it is written, then moves
 * it to `checking`. A timed-out or empty call, and a reached Daily limit,
 * fail it, so the page offers Try again. With a `wish`, the call rewrites
 * the earlier version, kept as the text before, shorter or in more detail.
 */
export async function writeChapterText(
  chapterId: string,
  wish?: RewriteWish,
): Promise<Written> {
  "use step";
  const supabase = createAdminClient();
  const chapter = await loadChapter(supabase, chapterId);
  if (chapter?.status === "checking") return "checking";
  if (chapter?.status !== "writing") return "done";
  const { input, sources } = await loadChapterSources(supabase, chapter);
  const stored = (text: string) => toStoredReferences(text, sources.materials);
  if (wish && chapter.previous_text) {
    const earlier = toShortReferences(chapter.previous_text, sources.materials);
    input.rewrite = { earlier, wish };
  }

  let storedAt = Date.now();
  const onText = async (text: string) => {
    if (Date.now() - storedAt < STORE_EVERY_MS) return;
    storedAt = Date.now();
    await setStatus(supabase, chapterId, "writing", "writing", {
      text: stored(text),
    });
  };
  await paceCall(LEFT_FREE);
  const text = await call(() =>
    meteredText(
      supabase,
      callScope(chapter, "chapter"),
      { ...chapterSettings(input), maxRetries: 0 },
      onText,
    ),
  );
  if (!text?.trim()) {
    await setStatus(supabase, chapterId, "writing", "failed");
    return "done";
  }
  await setStatus(supabase, chapterId, "writing", "checking", {
    text: stored(text.trim()),
  });
  return "checking";
}
writeChapterText.maxRetries = RATE_LIMITED_STEP_RETRIES;

/** The pages the chapter cites, as images, and all others as text. */
async function checkPages(
  supabase: AdminSupabase,
  shortText: string,
  { input, sources }: ChapterSources,
): Promise<{ images: CheckImage[]; morePages: string }> {
  const cited = new Set(
    referencesIn(shortText).map((ref) => `${ref.material}#${ref.page}`),
  );
  const imaged = input.pages
    .map((page, index) => ({ page, source: sources.pages[index]! }))
    .filter(({ page }) => cited.has(page.ref))
    .slice(0, MAX_CHECK_IMAGES);
  const materialIds = [...new Set(imaged.map((p) => p.source.materialId))];
  const materials = await supabase
    .from("materials")
    .select("id, media_type, storage_path")
    .in("id", materialIds);
  if (materials.error) failed("Loading the Materials", materials.error);

  const images: CheckImage[] = [];
  for (const material of materials.data) {
    const pages = await pageSource(supabase, material);
    for (const { page, source } of imaged) {
      if (source.materialId !== material.id) continue;
      const image = await pages.image(page.page);
      if (image) images.push({ ref: page.ref, ...image });
    }
  }
  const shown = new Set(images.map((image) => image.ref));
  return {
    images,
    morePages: pagesText(input.pages.filter((page) => !shown.has(page.ref))),
  };
}

/** What the check found: nothing left to do, or the mistakes to fix. */
export type Checked = { mistakes: string[] } | "done";

/**
 * Checks a `checking` chapter: the `check` call lists its claims against
 * the images of the pages it cites, and code adds what is broken in its
 * form. Nothing wrong makes it `checked`; a failed call, a timeout or a
 * reached Daily limit leave it readable as `unchecked`.
 */
export async function checkChapter(chapterId: string): Promise<Checked> {
  "use step";
  const supabase = createAdminClient();
  const chapter = await loadChapter(supabase, chapterId);
  if (chapter?.status !== "checking") return "done";
  const sources = await loadChapterSources(supabase, chapter);
  const text = toShortReferences(chapter.text, sources.sources.materials);
  const pages = await checkPages(supabase, text, sources);

  await paceCall(LEFT_FREE);
  const answer = await call(() =>
    meteredStream(supabase, callScope(chapter, "check"), {
      ...checkSettings({ numbered: numberedParagraphs(text), ...pages }),
      maxRetries: 0,
    }).then(async (result) => result && checkSchema.parse(await result.output)),
  );
  if (!answer) {
    await setStatus(supabase, chapterId, "checking", "unchecked");
    return "done";
  }
  const mistakes = [
    ...answer.claims
      .filter((claim) => claim.verdict === "wrong")
      .map(
        (claim) =>
          `Paragraph ${claim.paragraph} (${claim.kind}): ${claim.claim} Right: ${claim.correction ?? claim.workedOut}`,
      ),
    ...formFailures(text, {
      pages: sources.citable,
      language: sources.input.language,
    }).map((failure) => `Paragraph ${failure.paragraph}: ${failure.problem}`),
  ];
  if (mistakes.length === 0) {
    await setStatus(supabase, chapterId, "checking", "checked");
    return "done";
  }
  return { mistakes };
}
checkChapter.maxRetries = RATE_LIMITED_STEP_RETRIES;

/** Whether the fix was stored, or the chapter changed meanwhile. */
export type Fixed = "done" | "changed";

/**
 * Fixes the mistakes once with the `fix` call, which returns whole
 * paragraphs, and swaps only those. The text before stays for the marks and
 * Undo. A chapter changed meanwhile is fixed again on its new version; a
 * failed call leaves it `unchecked`.
 */
export async function fixChapter(
  chapterId: string,
  mistakes: string[],
): Promise<Fixed> {
  "use step";
  const supabase = createAdminClient();
  const chapter = await loadChapter(supabase, chapterId);
  if (chapter?.status !== "checking") return "done";
  const { input, sources } = await loadChapterSources(supabase, chapter);
  const text = toShortReferences(chapter.text, sources.materials);

  await paceCall(LEFT_FREE);
  const answer = await call(() =>
    meteredStream(supabase, callScope(chapter, "fix"), {
      ...fixSettings({
        numbered: numberedParagraphs(text),
        pages: pagesText(input.pages),
        mistakes,
      }),
      maxRetries: 0,
    }).then(async (result) => result && fixSchema.parse(await result.output)),
  );
  if (!answer) {
    await setStatus(supabase, chapterId, "checking", "unchecked");
    return "done";
  }
  const fixed = toStoredReferences(
    swapParagraphs(text, answer.paragraphs),
    sources.materials,
  );
  const { data, error } = await supabase
    .from("chapters")
    .update({
      text: fixed,
      previous_text: chapter.text,
      version: chapter.version + 1,
      status: "checked",
      updated_at: new Date().toISOString(),
    })
    .eq("id", chapterId)
    .eq("status", "checking")
    .eq("version", chapter.version)
    .select("id");
  if (error) failed("Storing the fixed chapter", error);
  return data.length > 0 ? "done" : "changed";
}
fixChapter.maxRetries = RATE_LIMITED_STEP_RETRIES;

/**
 * A call's answer; null when it failed, timed out, gave no valid answer
 * or met the Daily limit. The rate limit's retry is the step's.
 */
async function call<T>(run: () => Promise<T | null>): Promise<T | null> {
  try {
    return await run();
  } catch (error) {
    if (RetryableError.is(error)) throw error;
    console.warn(
      `A chapter call failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  }
}

/** Ends a chapter whose step failed for good: readable if it was written. */
export async function endChapter(chapterId: string): Promise<void> {
  "use step";
  const supabase = createAdminClient();
  await setStatus(supabase, chapterId, "writing", "failed");
  await setStatus(supabase, chapterId, "checking", "unchecked");
}
