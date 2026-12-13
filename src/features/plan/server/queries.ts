import "server-only";
import { z } from "zod";
import {
  loadBrief,
  loadExamScopes,
  loadExcludedMaterialIds,
} from "@/features/brief/server";
import { loadChunkSources } from "@/features/ingestion/server";
import { loadStoredMap, loadTopicTree } from "@/features/knowledge-map/server";
import { buildPlan, type Plan } from "@/features/plan/domain/plan";
import { requireUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";
import { planPath } from "@/features/plan/domain/plan-paths";

export type PlanView = {
  plan: Plan;
  /** The exam's date as `YYYY-MM-DD`; null until the Brief has one. */
  examDate: string | null;
};

/**
 * The signed-in Student's plan of a Course, calculated from the stored map,
 * the Brief and its exclusions on every read. Null when the id is malformed
 * or the Course is unknown or another Student's.
 */
export async function getPlan(courseId: string): Promise<PlanView | null> {
  await requireUser(planPath(courseId));
  if (!z.uuid().safeParse(courseId).success) return null;
  const supabase = await createClient();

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

  const plan = buildPlan({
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
  });
  return { plan, examDate: fields?.examDate ?? null };
}
