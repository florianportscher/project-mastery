import type { BoxId } from "@/features/dev-inspector/domain/tutoring-system";

const BLUEPRINT =
  "https://github.com/florianportscher/project-mastery/blob/main/docs/tutoring-blueprint.md";

/** The heading of `docs/tutoring-blueprint.md` each box belongs to. */
export const BLUEPRINT_ANCHORS: Record<BoxId, string> = {
  plan: "what-to-learn-first-priority",
  own: "asking-the-ai",
  next: "in-short",
  prepare: "in-short",
  quick: "as-long-and-detailed-as-this-student-needs",
  chapter: "1-read-the-chapter",
  ask: "asking-the-ai",
  graph: "2-connect-the-concept-graph",
  task: "3-solve-tasks-today-and-later",
  tasks: "3-solve-tasks-today-and-later",
  levels: "what-counts-as-learned",
};

/** The link to the part of the blueprint a box is about. */
export function blueprintLink(box: BoxId): string {
  return `${BLUEPRINT}#${BLUEPRINT_ANCHORS[box]}`;
}
