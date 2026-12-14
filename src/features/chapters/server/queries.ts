import "server-only";
import { z } from "zod";
import { getGraph, type GraphPage } from "@/features/chapters/server/graph";
import {
  displayText,
  picturesShown,
} from "@/features/chapters/domain/display-text";
import {
  chapterPath,
  graphPath,
  summaryPath,
} from "@/features/chapters/domain/chapter-paths";
import { loadTopicTree } from "@/features/knowledge-map/server";
import { getPlan } from "@/features/plan/server";
import { requireUser } from "@/lib/auth/user";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import type { Supabase } from "@/lib/supabase/types";

/** What a chapter's page shows. */
export type ChapterView = {
  id: string;
  status: "writing" | "checking" | "checked" | "unchecked" | "failed";
  /** Display-ready Markdown, with what changed marked. */
  text: string;
  /** The last question and its reply, the reply display-ready. */
  question: string | null;
  reply: string | null;
  /** Whether Undo has a text to go back to. */
  canUndo: boolean;
  kcNames: string[];
  /** The Course's Materials, for the page links. */
  materials: Array<{ id: string; name: string }>;
  /** Each picture shown, by `<material>/<page>/<number>`; null box: the whole page. */
  pictures: Record<
    string,
    { description: string; box: PictureBox | null } | undefined
  >;
};

type PictureBox = { left: number; top: number; right: number; bottom: number };

const picturesSchema = z
  .array(
    z.object({
      description: z.string(),
      box: z.object({
        left: z.number(),
        top: z.number(),
        right: z.number(),
        bottom: z.number(),
      }),
    }),
  )
  .nullable()
  .catch(null);

/** The Materials of a Course that still exist. */
async function loadMaterialNames(supabase: Supabase, courseId: string) {
  const { data, error } = await supabase
    .from("materials")
    .select("id, name")
    .eq("course_id", courseId)
    .order("position");
  if (error) failed("Loading the Materials", error);
  return data;
}

/** The stored boxes of the pictures `text` shows. */
async function loadPictures(
  supabase: Supabase,
  text: string,
): Promise<ChapterView["pictures"]> {
  const shown = picturesShown(text);
  const result: ChapterView["pictures"] = {};
  if (shown.length === 0) return result;
  const { data, error } = await supabase
    .from("material_pages")
    .select("material_id, page_number, pictures")
    .in("material_id", [...new Set(shown.map((s) => s.materialId))])
    .in("page_number", [...new Set(shown.map((s) => s.page))]);
  if (error) failed("Loading the pictures", error);
  for (const { materialId, page, picture } of shown) {
    const row = data.find(
      (r) => r.material_id === materialId && r.page_number === page,
    );
    const stored = picturesSchema.parse(row?.pictures)?.[picture - 1];
    result[`${materialId}/${page}/${picture}`] = {
      description: stored?.description ?? "A picture of the page",
      box: stored?.box ?? null,
    };
  }
  return result;
}

/**
 * A chapter of the signed-in Student for its page: the text with its
 * references resolved, what changed marked, and what is needed to draw its
 * pictures. Null when the chapter is unknown, another Student's or of
 * another Course.
 */
export async function getChapter(
  courseId: string,
  chapterId: string,
): Promise<ChapterView | null> {
  await requireUser(chapterPath(courseId, chapterId));
  if (
    !z.uuid().safeParse(courseId).success ||
    !z.uuid().safeParse(chapterId).success
  )
    return null;
  const supabase = await createClient();
  const [chapter, materials] = await Promise.all([
    supabase
      .from("chapters")
      .select(
        "id, status, text, previous_text, question, reply, chapter_kcs(position, kcs(name))",
      )
      .eq("id", chapterId)
      .eq("course_id", courseId)
      .maybeSingle(),
    loadMaterialNames(supabase, courseId),
  ]);
  if (chapter.error) failed("Loading the chapter", chapter.error);
  if (!chapter.data) return null;
  const row = chapter.data;
  const ids = new Set(materials.map((m) => m.id));
  const writing = row.status === "writing";
  const text = displayText({
    text: row.text,
    // A text still being written has no change to mark.
    previousText: writing ? null : row.previous_text,
    materialIds: ids,
  });
  return {
    id: row.id,
    status: row.status as ChapterView["status"],
    text,
    question: row.question,
    reply: row.reply
      ? displayText({ text: row.reply, previousText: null, materialIds: ids })
      : null,
    canUndo:
      row.previous_text !== null && !writing && row.status !== "checking",
    kcNames: row.chapter_kcs
      .toSorted((a, b) => a.position - b.position)
      .flatMap((link) => link.kcs?.name ?? []),
    materials,
    pictures: await loadPictures(supabase, row.text),
  };
}

/** All of a Course's chapters as one text. */
export type SummaryView = {
  /** The chapters in Topic order, each with its first heading as its title. */
  chapters: Array<{ id: string; title: string; text: string }>;
  /** The KCs of the plan no chapter teaches yet, in plan order. */
  missing: string[];
  materials: ChapterView["materials"];
  pictures: ChapterView["pictures"];
};

/** The first heading of a text, or the fallback. */
function titleOf(text: string, fallback: string): string {
  const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/m.exec(text)?.[1];
  return heading ?? fallback;
}

/**
 * The signed-in Student's Summary of a Course: every chapter with text, in
 * the order of the Topics, and the KCs of the plan that have none. Needs no
 * AI call and stores nothing. Null when the Course is unknown.
 */
export async function getSummary(
  courseId: string,
): Promise<SummaryView | null> {
  await requireUser(summaryPath(courseId));
  if (!z.uuid().safeParse(courseId).success) return null;
  const supabase = await createClient();
  const [chapters, materials, topics, plan] = await Promise.all([
    supabase
      .from("chapters")
      .select("id, text, created_at, chapter_kcs(position, kc_id, kcs(name))")
      .eq("course_id", courseId)
      .neq("text", "")
      .order("created_at"),
    loadMaterialNames(supabase, courseId),
    loadTopicTree(supabase, courseId),
    getPlan(courseId),
  ]);
  if (chapters.error) failed("Loading the chapters", chapters.error);
  if (!plan) return null;

  const place = new Map<string, number>();
  for (const kcId of topics.flatMap((topic) => topic.kcs))
    if (!place.has(kcId)) place.set(kcId, place.size);
  const firstPlace = (links: Array<{ kc_id: string }>) =>
    Math.min(...links.map((l) => place.get(l.kc_id) ?? Infinity));
  const ids = new Set(materials.map((m) => m.id));
  const ordered = chapters.data.toSorted(
    (a, b) => firstPlace(a.chapter_kcs) - firstPlace(b.chapter_kcs),
  );
  const taught = new Set(
    chapters.data.flatMap((c) => c.chapter_kcs.map((l) => l.kc_id)),
  );
  return {
    chapters: ordered.map((chapter) => {
      const text = displayText({
        text: chapter.text,
        previousText: null,
        materialIds: ids,
      });
      const names = chapter.chapter_kcs
        .toSorted((a, b) => a.position - b.position)
        .flatMap((l) => l.kcs?.name ?? []);
      return { id: chapter.id, title: titleOf(text, names.join(", ")), text };
    }),
    missing: plan.plan.entries
      .filter((entry) => !taught.has(entry.kcId))
      .map((entry) => entry.name),
    materials,
    pictures: await loadPictures(
      supabase,
      chapters.data.map((c) => c.text).join("\n"),
    ),
  };
}

/** The signed-in Student's graph of a Course; null when the id is malformed. */
export async function getGraphPage(
  courseId: string,
): Promise<GraphPage | null> {
  await requireUser(graphPath(courseId));
  if (!z.uuid().safeParse(courseId).success) return null;
  return getGraph(await createClient(), courseId);
}
