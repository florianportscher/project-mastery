import "server-only";
import { z } from "zod";
import {
  CHUNK_LABELS,
  type MaterialChunks,
  type ParseStatus,
} from "@/features/ingestion/types";
import { getUser } from "@/lib/auth/user";
import { allRows } from "@/lib/supabase/all-rows";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";

/**
 * The signed-in Student's Material with its chunks in reading order, or null
 * when the id is malformed, unknown, another Student's, or signed out. Row
 * Level Security scopes both reads.
 */
export async function getMaterialChunks(
  materialId: string,
): Promise<MaterialChunks | null> {
  if (!z.uuid().safeParse(materialId).success) return null;
  if (!(await getUser())) return null;
  const supabase = await createClient();

  const material = await supabase
    .from("materials")
    .select("course_id, name, parse_status")
    .eq("id", materialId)
    .maybeSingle();
  if (material.error) failed("Loading the Material", material.error);
  if (!material.data) return null;

  const chunks = await allRows("Loading the chunks", (from, to) =>
    supabase
      .from("chunks")
      .select("id, page_from, page_to, label, markdown")
      .eq("material_id", materialId)
      .order("position")
      .range(from, to),
  );

  const row = material.data;
  return {
    courseId: row.course_id,
    name: row.name,
    parseStatus: row.parse_status as ParseStatus,
    chunks: chunks.map((chunk) => ({
      id: chunk.id,
      pageFrom: chunk.page_from,
      pageTo: chunk.page_to,
      label: z.enum(CHUNK_LABELS).parse(chunk.label),
      markdown: chunk.markdown,
    })),
  };
}
