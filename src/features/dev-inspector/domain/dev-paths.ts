export const DEV_PATH = "/dev";
export const devCoursePath = (courseId: string) => `/dev/courses/${courseId}`;
export const devSessionsPath = (courseId: string) =>
  `${devCoursePath(courseId)}/sessions`;
export const devSessionPath = (courseId: string, sessionId: string) =>
  `${devSessionsPath(courseId)}/${sessionId}`;
export const devTutoringPath = (courseId: string) =>
  `${devCoursePath(courseId)}/tutoring`;
