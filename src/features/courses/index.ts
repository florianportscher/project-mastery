// Public API of the courses feature for any code, client or server.
// Server-only exports live in `server.ts`.
export { CourseList } from "./components/course-list";
export { CourseSwitcher } from "./components/course-switcher";
export { Materials } from "./components/materials";
export { SetupLink } from "./components/setup-link";
export { examCountdown } from "./domain/exam-countdown";
export {
  COURSE_LIST_PATH,
  materialChunksPath,
  materialsPath,
  pagesLabel,
} from "./domain/course-paths";
