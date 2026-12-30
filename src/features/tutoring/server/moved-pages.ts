import "server-only";
import type { CourseMap, Move } from "@/features/tutoring/domain/course-map";
import { figuresSchema } from "@/features/tutoring/domain/figures";
import { withPagesNow } from "@/features/tutoring/domain/new-version";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/**
 * A text that was written when the map had made `known` moves, with the pages
 * as they are now.
 */
export const withLaterMoves = (
  text: string,
  { documents, deleted = [], moves = [] }: CourseMap,
  known: number,
): string =>
  withPagesNow(
    text,
    moves.slice(known),
    [...documents, ...deleted].map(({ name }) => name),
  );

/**
 * Lets the Student's tasks point to the new versions of replaced Materials.
 * A second run finds no task that still points to an old one.
 */
export async function moveTasks(
  admin: AdminSupabase,
  course: { id: string; owner: string },
  moves: readonly Move[] = [],
): Promise<void> {
  if (moves.length === 0) return;
  const { data, error } = await admin
    .from("tasks")
    .select("id, material_ids, figures")
    .eq("course_id", course.id)
    .eq("owner", course.owner);
  if (error) failed("Loading the tasks", error);

  for (const { id, ...task } of data) {
    const before = {
      material_ids: task.material_ids,
      figures: figuresSchema.parse(task.figures),
    };
    const now = moves.reduce(
      ({ material_ids, figures }, { from, to, name, pages }) => ({
        material_ids: material_ids.map((each) => (each === from ? to : each)),
        figures: figures.map((figure) =>
          figure.materialId === from
            ? {
                ...figure,
                document: name,
                materialId: to,
                page: pages[figure.page - 1] ?? figure.page,
              }
            : figure,
        ),
      }),
      before,
    );
    if (JSON.stringify(now) === JSON.stringify(before)) continue;
    const { error } = await admin
      .from("tasks")
      .update(now)
      .eq("id", id)
      .eq("owner", course.owner);
    if (error) failed("Moving a task to the new version", error);
  }
}
