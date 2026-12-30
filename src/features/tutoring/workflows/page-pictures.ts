import "server-only";
import type { ModelMessage } from "ai";
import {
  figurePages,
  figurePlace,
  type FigurePage,
  type TopicFigures,
} from "@/features/tutoring/domain/figures";
import {
  isOpenPage,
  type CourseMap,
  type openDocuments,
} from "@/features/tutoring/domain/course-map";
import type { Passage } from "@/features/tutoring/domain/passages";
import { pageSource } from "@/features/ingestion/server";
import { allRows } from "@/lib/supabase/all-rows";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/** A page that a call is sent as a picture, and what it is to the call. */
export type PagePicture = FigurePage & {
  use: "exercise" | "task" | "solution";
};

const CAPTIONS: Record<PagePicture["use"], string> = {
  exercise: "A page of the exercises with a figure",
  task: "The student sees only the figures of this page, under the task",
  solution: "A page with a printed solution",
};

type Part =
  | { type: "text"; text: string }
  | { type: "file"; data: Uint8Array; mediaType: string };

/**
 * The pictures of some pages of a Course's Materials, each after a line that
 * names it. A page that cannot be drawn is named as missing: the work goes on
 * with the description of its figure.
 */
async function pictureParts(
  admin: AdminSupabase,
  { courseId, owner }: { courseId: string; owner: string },
  pictures: readonly PagePicture[],
): Promise<Part[]> {
  const { data: materials, error } = await admin
    .from("materials")
    .select("id, media_type, storage_path")
    .eq("course_id", courseId)
    .eq("owner", owner)
    .in("id", [...new Set(pictures.map(({ materialId }) => materialId))]);
  if (error) failed("Loading the Materials", error);
  const sources = new Map<string, ReturnType<typeof pageSource>>();
  const parts: Part[] = [];
  for (const picture of pictures) {
    const material = materials.find(({ id }) => id === picture.materialId);
    const caption = `${CAPTIONS[picture.use]}: ${figurePlace(picture)}`;
    try {
      if (!material) throw new Error("The Material is gone.");
      let source = sources.get(material.id);
      if (!source) {
        source = pageSource(admin, material);
        sources.set(material.id, source);
      }
      const image = await (await source).image(picture.page);
      if (!image) throw new Error("The page is blank.");
      parts.push(
        { type: "text", text: caption },
        { type: "file", data: image.bytes, mediaType: image.mediaType },
      );
    } catch (error) {
      console.error(`No picture of ${figurePlace(picture)}:`, error);
      parts.push({
        type: "text",
        text: `${caption}\n(Its picture could not be loaded. Go by the text.)`,
      });
    }
  }
  return parts;
}

/**
 * `messages` with the pictures at the end of the first one. They are added
 * for each call only, so no page's bytes go through the workflow's record.
 */
export async function withPictures(
  admin: AdminSupabase,
  course: { courseId: string; owner: string },
  messages: ModelMessage[],
  pictures: readonly PagePicture[],
): Promise<ModelMessage[]> {
  const [first, ...rest] = messages;
  if (pictures.length === 0 || first?.role !== "user") return messages;
  const text =
    typeof first.content === "string"
      ? [{ type: "text" as const, text: first.content }]
      : first.content;
  return [
    {
      role: "user",
      content: [...text, ...(await pictureParts(admin, course, pictures))],
    },
    ...rest,
  ];
}

/** The pages of a topic's exercises and solutions that hold a figure. */
export async function topicFigures(
  admin: AdminSupabase,
  { owner }: { owner: string },
  own: { exercises: Passage[]; solutions: Passage[] },
  /** From the Course's map, so their Materials are this Course's. */
  documents: ReturnType<typeof openDocuments>,
  /** The open passages and all questions, to know what is solved. */
  {
    passages,
    questions,
  }: { passages: Passage[] } & Pick<CourseMap, "questions">,
): Promise<TopicFigures> {
  const onTasks = [...own.exercises, ...own.solutions];
  const materialIds = documents
    .filter(({ id }) => onTasks.some(({ document }) => document === id))
    .map(({ materialId }) => materialId);
  if (materialIds.length === 0) return { shown: [], hidden: [] };
  const pages = await allRows("Loading the pages with figures", (from, to) =>
    admin
      .from("material_pages")
      .select("material_id, page_number, pictures")
      .eq("owner", owner)
      .in("material_id", materialIds)
      .order("id")
      .range(from, to),
  );
  // A parse labels passages and the preparation connects solutions with their
  // questions: either may miss one.
  const solved = [
    ...passages.filter(({ label }) => label === "solution"),
    ...questions.flatMap(({ solutions }) => solutions),
  ];
  // A page may also hold a piece of an exam that is kept for the end.
  const isOpen = (page: { material_id: string; page_number: number }) =>
    documents.some(
      (document) =>
        document.materialId === page.material_id &&
        isOpenPage(document, page.page_number),
    );
  return figurePages(
    own,
    documents,
    solved,
    pages
      .filter(
        (page) =>
          Array.isArray(page.pictures) &&
          page.pictures.length > 0 &&
          isOpen(page),
      )
      .map((page) => ({
        materialId: page.material_id,
        page: page.page_number,
      })),
  );
}
