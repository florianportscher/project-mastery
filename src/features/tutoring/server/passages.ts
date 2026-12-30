import "server-only";
import type { SourceChunk } from "@/features/tutoring/domain/passages";
import { allRows } from "@/lib/supabase/all-rows";
import type { Supabase } from "@/lib/supabase/types";

/**
 * The stored text of a Course's Materials, or of one, in reading order. A
 * workflow, which has no signed-in Student, gives the owner.
 */
export const loadChunks = (
  supabase: Supabase,
  courseId: string,
  { owner, materialId }: { owner?: string; materialId?: string } = {},
): Promise<SourceChunk[]> =>
  allRows("Loading the chunks", (from, to) => {
    let query = supabase
      .from("chunks")
      .select("material_id, page_from, page_to, heading, label, markdown")
      .eq("course_id", courseId);
    if (owner) query = query.eq("owner", owner);
    if (materialId) query = query.eq("material_id", materialId);
    return query.order("material_id").order("position").range(from, to);
  });
