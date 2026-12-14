/** A chapter's page. */
export function chapterPath(courseId: string, chapterId: string): string {
  return `/courses/${courseId}/chapters/${chapterId}`;
}

/** All of a Course's chapters as one text. */
export function summaryPath(courseId: string): string {
  return `/courses/${courseId}/summary`;
}

/** The Course's graph. */
export function graphPath(courseId: string): string {
  return `/courses/${courseId}/graph`;
}
