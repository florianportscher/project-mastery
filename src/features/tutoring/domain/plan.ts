import { z } from "zod";
import type { Topic } from "@/features/tutoring/domain/course-map";

/** `plan.json`: what the briefing found out and the Student confirms. */
export const planSchema = z.object({
  /** YYYY-MM-DD, or null while it is unknown. */
  examDate: z.iso.date().nullable(),
  hoursPerWeek: z.number().nullable(),
  goal: z.string(),
  background: z.string(),
  wishes: z.string(),
  /** Topic ids; every topic in none of the three is taught in depth. */
  briefly: z.array(z.string()),
  leftOut: z.array(z.string()),
  known: z.array(z.string()),
  /**
   * The Materials kept for a rehearsal at the end, as the Student chose. The
   * tutor never sees their tasks.
   */
  lockedMaterialIds: z.array(z.string()),
  confirmed: z.boolean(),
});

export type Plan = z.infer<typeof planSchema>;

export type TopicMode = "in depth" | "briefly" | "known" | "left out";

export function modeOf(plan: Plan, { id }: Pick<Topic, "id">): TopicMode {
  if (plan.leftOut.includes(id)) return "left out";
  if (plan.known.includes(id)) return "known";
  return plan.briefly.includes(id) ? "briefly" : "in depth";
}
