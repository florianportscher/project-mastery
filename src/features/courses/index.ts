// Public API of the courses feature for any code, client or server.
// Server-only exports live in `server.ts`.
export { CourseList } from "./components/course-list";
export { CourseNav } from "./components/course-nav";
export { CourseSwitcher } from "./components/course-switcher";
export { MaterialPicture } from "./components/material-picture";
export { MaterialViewer } from "./components/material-viewer";
export { Materials } from "./components/materials";
export {
  COURSE_LIST_PATH,
  coursePath,
  materialChunksPath,
  materialsPath,
  topicPath,
  topicsPath,
} from "./domain/course-paths";
