// Public API of the tasks feature for any code, client or server.
// Server-only exports live in `server.ts`.
export { TaskView } from "./components/task-view";
export { taskPath } from "./domain/task-paths";
// The plan page sends a photo of an exercise with the same field.
export { PhotoField } from "./components/photo-field";
export { usePhotos } from "./hooks/use-photos";
// The Mock exam: its sidebar link, list and run pages.
export { MockExamLink } from "./components/mock-exam-link";
export { MockExamList } from "./components/mock-exam-list";
export { MockExamRun } from "./components/mock-exam-run";
export { mockExamPath } from "./domain/exam-paths";
// The developer area puts the tasks' limits into its rules.
export {
  EARLIER_TASKS_SEEN,
  MOST_QUESTIONS,
  MOST_ROUNDS,
  MOST_TASKS,
  MOST_WRONG,
  PHOTO_DAYS,
  WRONG_IN_A_ROW,
} from "./domain/task-limits";
export { MOST_PHOTOS } from "./domain/photo-size";
