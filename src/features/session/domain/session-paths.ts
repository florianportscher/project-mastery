/**
 * Where a Course's open session goes on, at its next step. `readChapter`:
 * the Student pressed on from the chapter to its tasks.
 */
export function sessionPath(
  courseId: string,
  { readChapter = false } = {},
): string {
  return `/courses/${courseId}/session${readChapter ? "?from=chapter" : ""}`;
}
