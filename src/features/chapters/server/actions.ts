"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { chapterPath } from "@/features/chapters/domain/chapter-paths";
import { graphEditSchema } from "@/features/chapters/domain/graph";
import {
  compareGraph,
  saveGraph,
  type CompareOutcome,
  type SaveOutcome,
} from "@/features/chapters/server/graph";
import {
  askChapter,
  rewriteChapter,
  undoChapter,
} from "@/features/chapters/server/improve";
import { retryChapter } from "@/features/chapters/server/start-chapter";
import { dailyLimitReason } from "@/features/usage/server";
import { getUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";
import {
  parseActionInput,
  signedOut,
  type ActionResult,
} from "@/lib/validation/action";

const chapterSchema = z.object({ courseId: z.uuid(), chapterId: z.uuid() });
const passageSchema = z.string().trim().max(4000).nullable();

const askSchema = chapterSchema.extend({
  question: z.string().trim().min(1, "Write a question first.").max(2000),
  passage: passageSchema,
});
const improveSchema = chapterSchema.extend({
  wish: z.enum(["shorter", "longer"]),
  passage: passageSchema,
});

const busy = {
  ok: false,
  message: "The chapter is still being written. Try again in a moment.",
} as const;
const failedCall = {
  ok: false,
  message: "That did not work. Please try again.",
} as const;

/** What the Student wished for a marked passage, as a question to `ask`. */
const PASSAGE_WISH = {
  shorter: "Make this passage shorter. Keep what teaches.",
  longer: "Explain this passage in more detail.",
} as const;

/**
 * Asks about a chapter, or about the passage the Student marked in it. The
 * reply is stored on the chapter, so the page shows it after the refresh.
 */
export async function askAboutChapter(
  input: z.input<typeof askSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(askSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, chapterId, question, passage } = parsed.data;
  const outcome = await askChapter(await createClient(), chapterId, {
    question,
    passage: passage || null,
  });
  revalidatePath(chapterPath(courseId, chapterId));
  if (outcome === "answered") return { ok: true, data: undefined };
  if (outcome === "daily-limit")
    return { ok: false, message: dailyLimitReason };
  return outcome === "busy" ? busy : failedCall;
}

/** Shorter or More detail, for the marked passage or the whole chapter. */
export async function improveChapter(
  input: z.input<typeof improveSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(improveSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, chapterId, wish, passage } = parsed.data;
  const supabase = await createClient();
  const result: ActionResult = passage
    ? await askAboutChapter({
        courseId,
        chapterId,
        question: PASSAGE_WISH[wish],
        passage,
      })
    : (await rewriteChapter(supabase, chapterId, wish))
      ? { ok: true, data: undefined }
      : busy;
  revalidatePath(chapterPath(courseId, chapterId));
  return result;
}

/** Undo: brings the text before the last change back. */
export async function undoChapterChange(
  input: z.input<typeof chapterSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(chapterSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, chapterId } = parsed.data;
  const done = await undoChapter(await createClient(), chapterId);
  revalidatePath(chapterPath(courseId, chapterId));
  return done ? { ok: true, data: undefined } : busy;
}

/** Try again after a chapter failed. */
export async function tryChapterAgain(
  input: z.input<typeof chapterSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(chapterSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, chapterId } = parsed.data;
  const done = await retryChapter(await createClient(), chapterId);
  revalidatePath(chapterPath(courseId, chapterId));
  return done ? { ok: true, data: undefined } : failedCall;
}

const saveGraphSchema = z.object({
  courseId: z.uuid(),
  version: z.number().int().min(0),
  edit: graphEditSchema,
});
const compareGraphSchema = saveGraphSchema.omit({ edit: true });

/** Saves the graph as the editor shows it, if it was loaded at `version`. */
export async function saveGraphChanges(
  input: z.input<typeof saveGraphSchema>,
): Promise<ActionResult<SaveOutcome>> {
  const parsed = parseActionInput(saveGraphSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, version, edit } = parsed.data;
  return {
    ok: true,
    data: await saveGraph(await createClient(), courseId, version, edit),
  };
}

/** Compare: the `graph` call looks at what is new since the last comparison. */
export async function compareGraphChanges(
  input: z.input<typeof compareGraphSchema>,
): Promise<ActionResult<CompareOutcome>> {
  const parsed = parseActionInput(compareGraphSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, version } = parsed.data;
  return {
    ok: true,
    data: await compareGraph(await createClient(), courseId, version),
  };
}
