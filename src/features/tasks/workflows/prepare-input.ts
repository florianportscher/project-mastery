import "server-only";
import type { CourseSources } from "@/features/plan/server";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/** How many earlier tasks on the same KCs the `tasks` call sees. */
const EARLIER_TASKS = 2;

/**
 * The last tasks on any of the KCs, newest first. Only a session's tasks count;
 * Mock exam tasks are left out: an unseen exam reaches no other call (#624, rule 4).
 */
export async function earlierTasks(
  supabase: AdminSupabase,
  kcIds: readonly string[],
): Promise<string[]> {
  const links = await supabase
    .from("task_kcs")
    .select("task_id")
    .in("kc_id", [...kcIds]);
  if (links.error) failed("Loading the earlier tasks", links.error);
  const tasks = await supabase
    .from("tasks")
    .select("statement")
    .in("id", [...new Set(links.data.map((link) => link.task_id))])
    .neq("kind", "quick")
    .not("session_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(EARLIER_TASKS);
  if (tasks.error) failed("Loading the earlier tasks", tasks.error);
  return tasks.data.map((task) => task.statement);
}

/** The pages the KCs come from, as text for the `tasks` call. */
export function pagesText(sources: CourseSources): string {
  const name = new Map(sources.materials.map((m) => [m.id, m.name]));
  return sources.pages
    .map(
      (page) =>
        `### ${name.get(page.materialId)}, page ${page.page}\n\n${page.text}`,
    )
    .join("\n\n");
}

/**
 * The spot where a KC needed help last time: the mistake of its last With
 * help verdict, else what its steps of that task had to show. Null when
 * none is found.
 */
export async function helpedSpot(
  supabase: AdminSupabase,
  courseId: string,
  kcId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("results")
    .select("mistake, answers(tasks(steps))")
    .eq("course_id", courseId)
    .eq("kc_id", kcId)
    .eq("verdict", "with_help")
    .eq("disputed", false)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) failed("Loading where the KC needed help", error);
  if (!data) return null;
  if (data.mistake?.trim()) return data.mistake.trim();
  const steps = data.answers?.tasks?.steps;
  const shows = (Array.isArray(steps) ? steps : []).flatMap((step) =>
    step &&
    typeof step === "object" &&
    "kcId" in step &&
    step.kcId === kcId &&
    "shows" in step &&
    typeof step.shows === "string"
      ? [step.shows]
      : [],
  );
  return shows.join(" ") || null;
}
