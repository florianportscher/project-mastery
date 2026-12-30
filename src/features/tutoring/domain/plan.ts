import { z } from "zod";
import { hasMaterial, type Topic } from "@/features/tutoring/domain/course-map";
import type { Outline } from "@/features/tutoring/domain/outline";
import type { TopicStep } from "@/features/tutoring/domain/session";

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

/**
 * The topic to go on with: the first one in order that the plan teaches, the
 * Materials explain and the Student has neither read nor solved. One they
 * have begun comes before a new one.
 */
export function nextTopic(
  topics: readonly Topic[],
  plan: Plan,
  outline: Pick<Outline, "entries">,
  steps: ReadonlyMap<string, TopicStep>,
  except?: string,
): Topic | null {
  const open = topics.filter(
    (topic) =>
      topic.id !== except &&
      modeOf(plan, topic) !== "left out" &&
      hasMaterial(topic, outline) &&
      !["read", "solved"].includes(steps.get(topic.id) ?? ""),
  );
  return open.find(({ id }) => steps.has(id)) ?? open[0] ?? null;
}
