import "server-only";
import { CHAPTERS } from "@/features/tutoring/domain/chapter";
import type { SourceDocument } from "@/features/tutoring/domain/course-map";
import { figuresSchema } from "@/features/tutoring/domain/figures";
import { withPagesNow } from "@/features/tutoring/domain/new-version";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/** A document of the map, its new version, and where each page stands in it. */
type Moved = {
  old: SourceDocument;
  document: SourceDocument;
  pages: ReadonlyMap<number, number>;
};

/**
 * Lets the Student's tasks point to the new versions of replaced Materials,
 * and gives the chapters that name other pages now. A second run finds no
 * task that still points to an old one.
 */
export async function movePages(
  admin: AdminSupabase,
  course: { id: string; owner: string },
  moved: readonly Moved[],
): Promise<Record<string, string>> {
  if (moved.length === 0) return {};
  const [tasks, chapters] = await Promise.all([
    admin
      .from("tasks")
      .select("id, material_ids, figures")
      .eq("course_id", course.id)
      .eq("owner", course.owner),
    admin
      .from("course_files")
      .select("name, content")
      .eq("course_id", course.id)
      .eq("owner", course.owner)
      .like("name", `${CHAPTERS}%`),
  ]);
  if (tasks.error) failed("Loading the tasks", tasks.error);
  if (chapters.error) failed("Loading the chapters", chapters.error);

  const nowOf = (materialId: string) =>
    moved.find(({ old }) => old.materialId === materialId);
  for (const task of tasks.data) {
    const figures = figuresSchema.parse(task.figures);
    const isMoved = [
      ...task.material_ids,
      ...figures.map(({ materialId }) => materialId),
    ].some(nowOf);
    if (!isMoved) continue;
    const { error } = await admin
      .from("tasks")
      .update({
        material_ids: task.material_ids.map(
          (id) => nowOf(id)?.document.materialId ?? id,
        ),
        figures: figures.map((figure) => {
          const now = nowOf(figure.materialId);
          return now
            ? {
                ...figure,
                document: now.document.name,
                materialId: now.document.materialId,
                page: now.pages.get(figure.page) ?? figure.page,
              }
            : figure;
        }),
      })
      .eq("id", task.id)
      .eq("owner", course.owner);
    if (error) failed("Moving a task to the new version", error);
  }

  return Object.fromEntries(
    chapters.data.flatMap(({ name, content }) => {
      const now = moved.reduce(
        (text, { old, document, pages }) =>
          withPagesNow(text, { from: old.name, to: document.name }, pages),
        content,
      );
      return now === content ? [] : [[name, now]];
    }),
  );
}
