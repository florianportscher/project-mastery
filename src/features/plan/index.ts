// Public API of the plan feature for any code, client or server.
// Server-only exports live in `server.ts`.
export { PlanLink } from "./components/plan-link";
export { PlanPage } from "./components/plan-page";
export { planPath } from "./domain/plan-paths";
// The session's next step reads the plan, the levels and the mixing.
export { buildPlan } from "./domain/plan";
export { groupChapterKcs, mixDueKcs } from "./domain/mixing";
export { levelLine } from "./domain/level-line";
export {
  kcStates,
  stateOf,
  untestedDue,
  type KcState,
  type Verdict,
} from "./domain/levels";
export type { PlanInput } from "./domain/priority";
// The developer area puts the plan's numbers into its rules.
export { GOAL_SHARE } from "./domain/plan";
export { OLD_EXAMS_FOR_3, OTHERS_FOR_2 } from "./domain/priority";
export { KEPT_GAPS } from "./domain/levels";
export {
  COMES_ALONG_DAYS,
  KCS_PER_CHAPTER_TASK,
  KCS_PER_TASK,
  TASKS_PER_SESSION,
} from "./domain/mixing";
