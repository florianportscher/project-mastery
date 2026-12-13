/** Where a Course's open session goes on: the quick questions, then its chapter. */
export function sessionPath(courseId: string): string {
  return `/courses/${courseId}/session`;
}
