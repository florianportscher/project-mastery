import "server-only";
import { z } from "zod";
import { levelLine } from "@/features/plan/domain/level-line";
import { stateOf } from "@/features/plan/domain/levels";
import { buildPlan, type Plan } from "@/features/plan/domain/plan";
import { planPath } from "@/features/plan/domain/plan-paths";
import { loadKcStates, loadPlanInput } from "@/features/plan/server/plan-input";
import { requireUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";
import { localDay } from "@/lib/time-zone";
import { getTimeZone } from "@/lib/time-zone-server";

export type PlanView = {
  plan: Plan;
  /** The exam's date as `YYYY-MM-DD`; null until the Brief has one. */
  examDate: string | null;
  /** Each KC's level and when it comes back, as the page says it. */
  levels: Record<string, string>;
};

/**
 * The signed-in Student's plan of a Course, calculated from the stored map,
 * the Brief, its exclusions and the results on every read. Null when the id
 * is malformed or the Course is unknown or another Student's.
 */
export async function getPlan(courseId: string): Promise<PlanView | null> {
  await requireUser(planPath(courseId));
  if (!z.uuid().safeParse(courseId).success) return null;
  const supabase = await createClient();
  const { input, examDate } = await loadPlanInput(supabase, courseId);
  const states = await loadKcStates(supabase, courseId, examDate);
  const today = localDay(new Date(), await getTimeZone());
  const learned = new Set(
    [...states]
      .filter(([, s]) => s.level === "alone" || s.level === "kept")
      .map(([id]) => id),
  );
  return {
    plan: buildPlan({ ...input, learned }),
    examDate,
    levels: Object.fromEntries(
      input.kcs.map((kc) => [kc.id, levelLine(stateOf(states, kc.id), today)]),
    ),
  };
}

/** Each KC's level line of a Course, for the Course map. */
export async function getKcLevels(
  courseId: string,
): Promise<Record<string, string>> {
  return (await getPlan(courseId))?.levels ?? {};
}
