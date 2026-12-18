import type { PhaseKind } from "@/features/dev-inspector/domain/session-story";

const BLUEPRINT =
  "https://github.com/florianportscher/project-mastery/blob/main/docs/tutoring-blueprint.md";

/** The heading of `docs/tutoring-blueprint.md` each phase belongs to. */
export const BLUEPRINT_ANCHORS: Record<PhaseKind, string> = {
  own: "in-short",
  quick: "as-long-and-detailed-as-this-student-needs",
  chapter: "1-read-the-chapter",
  prepare: "3-solve-tasks-today-and-later",
  task: "3-solve-tasks-today-and-later",
  graph: "2-connect-the-concept-graph",
  other: "in-short",
  end: "what-counts-as-learned",
};

/** The link to the part of the blueprint a phase is about. */
export function blueprintLink(kind: PhaseKind): string {
  return `${BLUEPRINT}#${BLUEPRINT_ANCHORS[kind]}`;
}
