/** A task's page. */
export function taskPath(courseId: string, taskId: string): string {
  return `/courses/${courseId}/tasks/${taskId}`;
}
