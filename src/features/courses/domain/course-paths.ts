export const COURSE_LIST_PATH = "/courses";

/** Where opening a Course leads: the next step of studying it. */
export function coursePath(courseId: string): string {
  return `${COURSE_LIST_PATH}/${courseId}`;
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

/** Where the pages of a Course's topics are. */
export function topicsPath(courseId: string): string {
  return `${coursePath(courseId)}/topics`;
}

export function topicPath(courseId: string, topicId: string): string {
  return `${topicsPath(courseId)}/${topicId}`;
}
