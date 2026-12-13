import "server-only";
import { start } from "workflow/api";
import { pagesText, type RewriteWish } from "@/features/chapters/ai/chapter";
import { askSchema, askSettings } from "@/features/chapters/ai/ask";
import {
  numberedParagraphs,
  swapParagraphs,
} from "@/features/chapters/domain/paragraphs";
import {
  toShortReferences,
  toStoredReferences,
} from "@/features/chapters/domain/references";
import {
  callScope,
  loadChapter,
  loadChapterSources,
  type ChapterRow,
} from "@/features/chapters/workflows/chapter-input";
import { writeChapter } from "@/features/chapters/workflows/write-chapter";
import { meteredStream } from "@/features/usage/server";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/**
 * Asking about a chapter and improving it (#626): the `ask` call answers
 * and swaps only the paragraphs it returns, Shorter and More detail of the
 * whole chapter write it again, and Undo swaps the text with the one before.
 * Only the last change is kept. Each runs on the Student's session client,
 * or the admin client for background work, and applies to the version it
 * was read from.
 */

/** How often `ask` runs again when the chapter changed meanwhile. */
const MAX_ASK_RUNS = 3;

/** A chapter can be asked about once its text is written. */
const ASKABLE = new Set(["checking", "checked", "unchecked"]);

export type AskOutcome =
  /** The reply is stored, with the changed paragraphs if there were any. */
  | "answered"
  /** The chapter is being written, failed or is not the Student's. */
  | "busy"
  | "daily-limit"
  /** The call failed: the page offers Try again. */
  | "failed";

/**
 * Answers `question` about a chapter, or about the `passage` the Student
 * marked in it, and stores the reply. When the call says the text was
 * unclear, only the paragraphs it returns change, the text before stays
 * for Undo and the marks. If the chapter changed while the call ran, the
 * call runs again on the new version. "Shorter" and "More detail" of a
 * marked passage are questions too.
 */
export async function askChapter(
  supabase: Supabase,
  chapterId: string,
  request: { question: string; passage: string | null },
): Promise<AskOutcome> {
  for (let run = 0; run < MAX_ASK_RUNS; run += 1) {
    const chapter = await loadChapter(supabase, chapterId);
    if (!chapter || !ASKABLE.has(chapter.status)) return "busy";
    const outcome = await askOnce(supabase, chapter, request);
    if (outcome !== "changed") return outcome;
  }
  return "failed";
}

async function askOnce(
  supabase: Supabase,
  chapter: ChapterRow,
  request: { question: string; passage: string | null },
): Promise<AskOutcome | "changed"> {
  const { input, sources } = await loadChapterSources(supabase, chapter);
  const text = toShortReferences(chapter.text, sources.materials);
  let answer;
  try {
    const result = await meteredStream(supabase, callScope(chapter, "ask"), {
      ...askSettings({
        language: input.language,
        numbered: numberedParagraphs(text),
        pages: pagesText(input.pages),
        ...request,
      }),
      maxRetries: 1,
    });
    if (!result) return "daily-limit";
    answer = askSchema.parse(await result.output);
  } catch (error) {
    console.warn(
      `The ask call failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return "failed";
  }

  const stored = (value: string) =>
    toStoredReferences(value, sources.materials);
  const reply = {
    question: request.question,
    reply: stored(answer.reply.trim()),
    updated_at: new Date().toISOString(),
  };
  const changed =
    answer.paragraphs.length > 0
      ? stored(swapParagraphs(text, answer.paragraphs))
      : chapter.text;
  if (changed === chapter.text) {
    const { error } = await supabase
      .from("chapters")
      .update(reply)
      .eq("id", chapter.id);
    if (error) failed("Storing the reply", error);
    return "answered";
  }
  const { data, error } = await supabase
    .from("chapters")
    .update({
      ...reply,
      text: changed,
      previous_text: chapter.text,
      version: chapter.version + 1,
    })
    .eq("id", chapter.id)
    .eq("version", chapter.version)
    .select("id");
  if (error) failed("Storing the changed chapter", error);
  return data.length > 0 ? "answered" : "changed";
}

/**
 * Writes the whole chapter again, shorter or in more detail, with its
 * check; the text before stays for Undo. False when the chapter is being
 * written or checked, or changed meanwhile.
 */
export async function rewriteChapter(
  supabase: Supabase,
  chapterId: string,
  wish: RewriteWish,
): Promise<boolean> {
  const chapter = await loadChapter(supabase, chapterId);
  if (chapter?.status !== "checked" && chapter?.status !== "unchecked")
    return false;
  const { data, error } = await supabase
    .from("chapters")
    .update({
      text: "",
      previous_text: chapter.text,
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
    await start(writeChapter, [chapterId, wish]);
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

/**
 * Undo: swaps the text with the one before the last change. A failed
 * rewrite comes back readable, but unchecked. False when there is nothing
 * to undo, the chapter is being written or checked, or it changed
 * meanwhile.
 */
export async function undoChapter(
  supabase: Supabase,
  chapterId: string,
): Promise<boolean> {
  const chapter = await loadChapter(supabase, chapterId);
  if (
    chapter?.previous_text == null ||
    chapter.status === "writing" ||
    chapter.status === "checking"
  )
    return false;
  const { data, error } = await supabase
    .from("chapters")
    .update({
      text: chapter.previous_text,
      previous_text: chapter.text,
      version: chapter.version + 1,
      status: chapter.status === "failed" ? "unchecked" : chapter.status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", chapterId)
    .eq("version", chapter.version)
    .select("id");
  if (error) failed("Undoing the change", error);
  return data.length > 0;
}
