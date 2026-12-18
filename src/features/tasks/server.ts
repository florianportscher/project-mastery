// Public API of the tasks feature for server code only.
import "server-only";

export { getTaskPage } from "./server/queries";
export { writeQuickQuestions } from "./server/quick-questions";
// The `tasks` smoke check runs the whole path without the pages.
export { askForHelp } from "./server/help";
export { correctAnswer, handInAnswer } from "./server/answers";
export { prepareTasks } from "./workflows/prepare-tasks";
// The Mock exam: preparing, sitting, handing in and its feedback.
export {
  handInMockExam,
  prepareMockExam,
  retryExamFeedback,
  saveExamAnswer,
  startMockExam,
} from "./server/exam-runs";
export { listMockExams, loadExamRun } from "./server/exam-queries";
// The Mock exam smoke check reads how a stored judgement follows its flaws.
export { judgementOf } from "./domain/verdicts";
export { getMockExamList, getMockExamRunPage } from "./server/exam-page";
// The `mock` smoke check runs the workflows without the runtime.
export { gradeExamRun } from "./workflows/exam-clock";
export { prepareExamRun } from "./workflows/prepare-exam";
// The developer area shows each call's settings, prompt and answer form.
export {
  quickQuestionsSchema,
  quickQuestionsSettings,
} from "./ai/quick-questions";
export { tasksSchema, tasksSettings } from "./ai/tasks";
export { solveSchema, solveSettings } from "./ai/solve";
export { feedbackSchema, feedbackSettings } from "./ai/feedback";
export { helpSchema, helpSettings } from "./ai/help";
