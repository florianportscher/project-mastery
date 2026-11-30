import "server-only";
import { buildFlags } from "@/features/dev-inspector/domain/flags";
import type { DevUnit, Flags, Snapshot } from "@/features/dev-inspector/types";
import {
  MIN_UNIT_COVERAGE,
  loadCourseUnits,
  unitKey,
} from "@/features/knowledge-map/server";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import type { Supabase } from "@/lib/supabase/types";

export type CourseInspection = {
  snapshot: Snapshot;
  units: DevUnit[];
  flags: Flags;
};

/**
 * What the parse and build stored for a Course, its units and suspect
 * spots, read as the signed-in developer, so only their own Courses: null
 * for any other. Callers check access with `requireDeveloper` first.
 */
export async function getCourseInspection(
  courseId: string,
): Promise<CourseInspection | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("course_build_snapshot", {
    p_course_id: courseId,
  });
  if (error) failed("Reading the build snapshot", error);
  if (data === null) return null;
  // The SQL function defines the shape (types.ts).
  const snapshot = data as unknown as Snapshot;
  const units = await courseUnits(supabase, courseId, snapshot);
  return {
    snapshot,
    units,
    flags: buildFlags(snapshot, units, MIN_UNIT_COVERAGE),
  };
}

/**
 * The batches the build forms from the current chunks and its stored
 * Exercise grouping (`loadCourseUnits`): teaching batches in Course order,
 * then exercise batches, each with its stored extraction if any.
 */
async function courseUnits(
  supabase: Supabase,
  courseId: string,
  snapshot: Snapshot,
): Promise<DevUnit[]> {
  const extractionOf = new Map(
    snapshot.extractions.map((e) => [unitKey(e), e]),
  );
  const units = (
    await Promise.all([
      loadCourseUnits(supabase, courseId, "content"),
      loadCourseUnits(supabase, courseId, "exercise"),
    ])
  ).flat();
  return units.map((unit) => {
    const key = unitKey(unit);
    const extraction = extractionOf.get(key) ?? null;
    return {
      key,
      kind: unit.kind,
      materialId: unit.materialId,
      batch: unit.batch,
      title: unit.title,
      chunkIds: unit.chunks.map((chunk) => chunk.id),
      extraction,
      promptCurrent: extraction?.promptDigest === unit.promptDigest,
    };
  });
}

/** One chunk's Markdown, for a developer who owns it; null for any other. */
export async function getChunkMarkdown(
  chunkId: string,
): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("chunks")
    .select("markdown")
    .eq("id", chunkId)
    .maybeSingle();
  if (error) failed("Reading the chunk", error);
  return data?.markdown ?? null;
}
