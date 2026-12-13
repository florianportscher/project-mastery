// Public API of the courses feature for server code only.
import "server-only";

export { getCourse, getCourseList, getMaterialList } from "./server/queries";
// Also in `index.ts`. Server code that smoke checks load imports them from
// here, because `index.ts` loads React components, which fail outside Next.js.
export { materialChunksPath, pagesLabel } from "./domain/course-paths";
