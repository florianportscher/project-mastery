export const COURSE_LIST_PATH = "/courses";

/** Where opening a Course leads: its Materials, until the tutor has a page. */
export function coursePath(courseId: string): string {
  return materialsPath(courseId);
}

export function materialsPath(courseId: string): string {
  return `${COURSE_LIST_PATH}/${courseId}/materials`;
}

/** The text a parsed Material was read into. */
export function materialChunksPath(
  courseId: string,
  materialId: string,
): string {
  return `${materialsPath(courseId)}/${materialId}`;
}
