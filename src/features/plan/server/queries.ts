import "server-only";
import { z } from "zod";
import { buildPlan, type Plan } from "@/features/plan/domain/plan";
import { planPath } from "@/features/plan/domain/plan-paths";
import { loadPlanInput } from "@/features/plan/server/plan-input";
import { requireUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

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
  const { input, examDate } = await loadPlanInput(supabase, courseId);
  return { plan: buildPlan(input), examDate };
}
