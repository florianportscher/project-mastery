import type { SessionEvent } from "@/features/dev-inspector/domain/session-events";

const BLUEPRINT =
  "https://github.com/florianportscher/project-mastery/blob/main/docs/tutoring-blueprint.md";

/** The heading of `docs/tutoring-blueprint.md` each kind of row belongs to. */
export const BLUEPRINT_ANCHORS: Record<SessionEvent["kind"], string> = {
  start: "in-short",
  quick: "as-long-and-detailed-as-this-student-needs",
  chapter: "1-read-the-chapter",
  question: "asking-the-ai",
  task: "3-solve-tasks-today-and-later",
  answer: "3-solve-tasks-today-and-later",
  result: "what-counts-as-learned",
  call: "in-short",
  finish: "in-short",
  rating: "in-short",
};

/** The link to the part of the blueprint a row of this kind is about. */
export function blueprintLink(kind: SessionEvent["kind"]): string {
  return `${BLUEPRINT}#${BLUEPRINT_ANCHORS[kind]}`;
}
