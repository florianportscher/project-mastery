// Public API of the tasks feature for any code, client or server.
// Server-only exports live in `server.ts`.
export { TaskView } from "./components/task-view";
export { taskPath } from "./domain/task-paths";
// The plan page sends a photo of an exercise with the same field.
export { PhotoField } from "./components/photo-field";
export { usePhotos } from "./hooks/use-photos";
// The Mock exam (#630): its sidebar link, list and run pages.
export { MockExamLink } from "./components/mock-exam-link";
export { MockExamList } from "./components/mock-exam-list";
export { MockExamRun } from "./components/mock-exam-run";
export { mockExamPath } from "./domain/exam-paths";
