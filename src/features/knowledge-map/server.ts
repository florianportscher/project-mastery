// Public API of the knowledge-map feature for server code only: reading a
// Course's map and its build workflow.
import "server-only";

// Also in `index.ts`: `index.ts` loads React components, which fail outside
// Next.js, so server code that smoke checks load imports it from here.
export { courseMapPath } from "./domain/map-paths";
export { loadCourseTopics } from "./server/course-topics";
export { getKnowledgeMap } from "./server/queries";
export { getTopicNames } from "./server/topic-names";
export { buildKnowledgeMap } from "./workflows/build-knowledge-map";
// The map smoke check reads the units a KC may cite from.
export { loadCourseUnits, unitKey } from "./workflows/course-units";
// The grouping smoke check runs the grouping step alone.
export { groupExercises } from "./workflows/group-steps";
// The developer view forms the units from its snapshot as the build does.
export { batchTitle } from "./domain/teaching-batches";
export { extractionDigest } from "./workflows/course-units";
export { formUnits } from "./domain/form-units";
export { exerciseLabel } from "./domain/exercise-label";
export { MIN_UNIT_COVERAGE } from "./domain/unit-coverage";
// `pnpm replay` rebuilds archived build calls with the current prompts.
export { MAP_CALL_REPLAYS } from "./ai/replay";
// The plan reads the stored map and its Topic tree.
export { loadStoredMap } from "./server/stored-map";
export { loadTopicTree } from "./server/stored-topics";
// Tasks compare their final answers with the check of the answer keys.
export {
  checkEachAnswer,
  isReadableAnswer,
  type AnswerKey,
} from "./server/answer-check";
