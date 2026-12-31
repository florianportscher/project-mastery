import { z } from "zod";
import {
  closedPages,
  WEIGHTS,
  isTaught,
  type CourseMap,
  type Topic,
} from "@/features/tutoring/domain/course-map";
import type { FigurePage } from "@/features/tutoring/domain/figures";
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
   * The old exams kept for a rehearsal at the end, as the Student chose: ids
   * of parts, such as P9. The tutor sees neither their tasks nor their
   * printed solutions.
   */
  keptParts: z.array(z.string()),
  /**
   * The old exams and exercise sheets that say nothing about the coming exam,
   * as the Student said: ids of parts. They count for no topic, and no task
   * comes from them. Every other one counts, also one that comes later.
   */
  notRelevant: z.array(z.string()).default([]),
  /**
   * What the groups of exercises count, by their id, where the Student decided
   * about one. Every other one counts as the map suggests.
   */
  groupWeights: z.record(z.string(), z.enum(WEIGHTS)).default({}),
  /**
   * The groups in which nothing was to solve when the Student decided about
   * them: there the decision is also about such exercises.
   */
  wholeGroups: z.array(z.string()).default([]),
  /** When the last kept one was added, or null when none is kept. */
  keptSince: z.iso.datetime().nullable(),
  confirmed: z.boolean(),
});

export type Plan = z.infer<typeof planSchema>;

/**
 * The plan that counts when the Student asks something. Until they confirm
 * one, every old exam is closed, because they may still keep any of them. A
 * plan that they change was open before, so what came of the exams is closed
 * from now on too.
 */
export function planForQuestions(
  { parts }: Pick<CourseMap, "parts">,
  plan: Plan | null,
): Plan {
  if (plan?.confirmed) return plan;
  const exams = parts.filter(({ kind }) => kind === "exam");
  const hadPlan = plan !== null && exams.length > 0;
  return {
    examDate: null,
    hoursPerWeek: null,
    goal: "",
    background: "",
    wishes: "",
    briefly: [],
    leftOut: [],
    known: [],
    notRelevant: [],
    groupWeights: {},
    wholeGroups: [],
    keptSince: null,
    confirmed: false,
    ...plan,
    keptParts: [
      ...new Set([...(plan?.keptParts ?? []), ...exams.map(({ id }) => id)]),
    ],
    ...(hadPlan && { keptSince: new Date().toISOString() }),
  };
}

/**
 * Whether a task may come from an exam that the Student kept for the end only
 * after it was made: it was made from a Material with something kept in it.
 * One made since then can't, because nothing kept is sent. A task is withheld
 * too when one of its figures is on a page that also holds something kept:
 * the page is shown and sent as a picture.
 */
export function isWithheld(
  task: {
    material_ids: readonly string[];
    created_at: string;
    figures: readonly FigurePage[];
  },
  map: CourseMap,
  { keptParts, keptSince }: Pick<Plan, "keptParts" | "keptSince">,
): boolean {
  if (keptSince === null || Date.parse(task.created_at) > Date.parse(keptSince))
    return false;
  return closedPages(map, keptParts).some(
    ({ materialId, pageFrom, pageTo }) =>
      task.material_ids.includes(materialId) ||
      task.figures.some(
        (figure) =>
          figure.materialId === materialId &&
          figure.page >= pageFrom &&
          figure.page <= pageTo,
      ),
  );
}

export type TopicMode = "in depth" | "briefly" | "known" | "left out";

export function modeOf(plan: Plan, { id }: Pick<Topic, "id">): TopicMode {
  if (plan.leftOut.includes(id)) return "left out";
  if (plan.known.includes(id)) return "known";
  return plan.briefly.includes(id) ? "briefly" : "in depth";
}

/**
 * The topic to go on with: the first one in order that the plan teaches and
 * the Student has neither solved, with help or without, nor left after its
 * chapter. One they have begun comes before a new one.
 */
export function nextTopic(
  topics: readonly Topic[],
  plan: Plan,
  steps: ReadonlyMap<string, TopicStep>,
  except?: string,
): Topic | null {
  const open = topics.filter(
    (topic) =>
      topic.id !== except &&
      // Of the others only what the Student did in them is left.
      isTaught(topic) &&
      modeOf(plan, topic) !== "left out" &&
      !["read", "helped", "solved"].includes(steps.get(topic.id) ?? ""),
  );
  return open.find(({ id }) => steps.has(id)) ?? open[0] ?? null;
}
