// Public API of the dev-inspector feature for server code only: who may see
// the developer view, and what it reads.
import "server-only";

export { isDeveloper, requireDeveloper } from "./server/access";
export { getCourseInspection } from "./server/snapshot";
export { isBuildFlagged } from "./server/developer-flags";
export { getCourseCalls } from "./server/calls";
export {
  getCourseName,
  getDeveloperCourses,
  getSessionList,
  getSessionTimeline,
} from "./server/sessions";
