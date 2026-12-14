/** The Mock exam: the old exams to choose from. */
export function mockExamPath(courseId: string): string {
  return `/courses/${courseId}/mock-exam`;
}

/** One run of a Mock exam: its preparation, the sitting and its result. */
export function mockExamRunPath(courseId: string, runId: string): string {
  return `${mockExamPath(courseId)}/${runId}`;
}
