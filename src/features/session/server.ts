// Public API of the session feature for server code only.
import "server-only";

export {
  getOpenSession,
  getSessionEnd,
  sessionOf,
  getSessionQuestions,
  hasAnsweredTask,
  getSessionStep,
  getTaskProgress,
  getPreparationStage,
} from "./server/queries";
export { goOnToTasks } from "./server/actions";
// The developer view shows what the next step is calculated from.
export { loadSessionFacts } from "./server/session-facts";
export { nextStep, type NextStep, type SessionFacts } from "./domain/next-step";
