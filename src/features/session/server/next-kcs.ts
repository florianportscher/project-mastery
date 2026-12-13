import "server-only";
import type { ChapterKcsInput } from "@/features/chapters";
import { loadStoredMap, loadTopicTree } from "@/features/knowledge-map/server";
import { getPlan } from "@/features/plan/server";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/**
 * What the choice of the next chapter's KCs reads: the plan's order of what
 * is still to learn, the KCs that already have a chapter, and the map's
 * Topics, Exercises and Prerequisites. Null when the Course has no plan.
 */
export async function loadChapterKcsInput(
  supabase: Supabase,
  courseId: string,
): Promise<ChapterKcsInput | null> {
  const [view, map, topics, taught] = await Promise.all([
    getPlan(courseId),
    loadStoredMap(supabase, courseId),
    loadTopicTree(supabase, courseId),
    supabase.from("chapter_kcs").select("kc_id").eq("course_id", courseId),
  ]);
  if (!view) return null;
  if (taught.error) failed("Loading the taught KCs", taught.error);
  return {
    order: view.plan.entries.filter((e) => !e.learned).map((e) => e.kcId),
    taught: new Set(taught.data.map((row) => row.kc_id)),
    topics: topics.map((topic) => topic.kcs),
    exercises: map.exercises.map((exercise) => exercise.kcs),
    prerequisites: map.prerequisites,
  };
}
