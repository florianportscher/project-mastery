import "server-only";
import {
  loadBrief,
  loadExamScopes,
  loadExcludedMaterialIds,
} from "@/features/brief/server";
import { loadChunkSources } from "@/features/ingestion/server";
import { loadStoredMap, loadTopicTree } from "@/features/knowledge-map/server";
import {
  kcStates,
  type KcState,
  type Verdict,
} from "@/features/plan/domain/levels";
import type { PlanInput } from "@/features/plan/domain/priority";
import { allRows } from "@/lib/supabase/all-rows";
import type { Supabase } from "@/lib/supabase/types";

/**
 * What the plan is calculated from, read from the stored map, the Brief and
 * its exclusions, on the admin client or a Student's session client.
 */
export async function loadPlanInput(
  supabase: Supabase,
  courseId: string,
): Promise<{ input: PlanInput; examDate: string | null }> {
  const [map, topics, brief, scopes, excludedMaterialIds] = await Promise.all([
    loadStoredMap(supabase, courseId),
    loadTopicTree(supabase, courseId),
    loadBrief(supabase, courseId),
    loadExamScopes(supabase, courseId),
    loadExcludedMaterialIds(supabase, courseId),
  ]);
  const chunks = await loadChunkSources(supabase, [
    ...map.kcs.flatMap((kc) => kc.sources),
    ...map.exercises.map((exercise) => exercise.questionChunk),
  ]);
  const materialOf = new Map(chunks.map((c) => [c.id, c.materialId]));
  const fields = brief?.fields;

  return {
    input: {
      kcs: map.kcs.map((kc) => ({
        id: kc.id,
        name: kc.name,
        materialIds: [
          ...new Set(kc.sources.flatMap((id) => materialOf.get(id) ?? [])),
        ],
        topicIds: topics
          .filter((topic) => topic.kcs.includes(kc.id))
          .map((topic) => topic.id),
      })),
      prerequisites: map.prerequisites,
      exercises: map.exercises.map((exercise) => ({
        kcIds: exercise.kcs,
        oldExam: exercise.oldExam === true,
        materialId: materialOf.get(exercise.questionChunk) ?? null,
      })),
      examScopes: scopes.map(({ topicId, scope }) => ({ topicId, scope })),
      excludedMaterialIds,
      similarity: fields?.similarity ?? null,
      goalShare: fields?.goalShare ?? null,
      goal: fields?.goal ?? null,
    },
    examDate: fields?.examDate ?? null,
  };
}

/** Every KC's level and date in a Course, from its results in the order they came. */
export async function loadKcStates(
  supabase: Supabase,
  courseId: string,
  examDate: string | null,
): Promise<Map<string, KcState>> {
  const rows = await allRows("Loading the results", (from, to) =>
    supabase
      .from("results")
      .select("kc_id, verdict, day, disputed")
      .eq("course_id", courseId)
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  return kcStates(
    rows.map((row) => ({
      kcId: row.kc_id,
      verdict: row.verdict as Verdict,
      day: row.day,
      disputed: row.disputed,
    })),
    examDate,
  );
}
