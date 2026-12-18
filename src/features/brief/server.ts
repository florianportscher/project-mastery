// Public API of the brief feature for server code only.
import "server-only";

export { handleBriefRequest, respondInBrief } from "./server/handler";
export {
  getBrief,
  getIntakeDone,
  getUnansweredExamCount,
} from "./server/queries";

// The plan reads the Brief's facts and what it leaves out.
export { loadBrief } from "./server/brief-store";
export { loadExamScopes } from "./server/exam-scopes";
export { loadExcludedMaterialIds } from "./server/excluded-materials";

// The developer area describes the Brief's call from its live settings.
export { briefReplySettings, STEP_TIMEOUT_MS } from "./ai/reply";
export { briefTools } from "./ai/tools";
