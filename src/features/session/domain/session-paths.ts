/**
 * Where a Course's open session goes on, at its next step. `afterChapter`:
 * the Student just pressed on from the chapter, so the graph is offered once.
 */
export function sessionPath(
  courseId: string,
  { afterChapter = false } = {},
): string {
  return `/courses/${courseId}/session${afterChapter ? "?from=chapter" : ""}`;
}
