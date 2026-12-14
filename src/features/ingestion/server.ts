// Public API of the ingestion feature for server code only: starting a
// Material's parse and reading its chunks.
import "server-only";

export { chunkAnchor } from "./domain/chunk-anchor";
export { withLease } from "./domain/parse-state";
export { isValidBox, type PagePicture } from "./domain/pictures";
export { getMaterialChunks } from "./server/chunk-queries";
export {
  loadAdminChunks,
  loadCourseChunkSpans,
  loadChunkSources,
} from "./server/course-chunks";
export { loadCourseLanguage } from "./server/course-language";
export { searchChunks } from "./server/search-chunks";
export { startParse } from "./server/start-parse";
export { parseMaterial } from "./workflows/parse-material";
// The chapter check shows the pages it compares with as images.
export { pageSource } from "./workflows/page-images";
