// Public API of the study feature for any code: the AI's tutor context in a
// Chat as text, and the views of what study owns (the Memory card and the
// study plan), which pages pass into the Brief's panel and the map as slots.
// Server-only exports, the AI's instructions among them, live in `server.ts`.
export { renderTutorContext } from "./ai/context";
export { CloseCard } from "./components/close-card";
export { EndSessionButton } from "./components/end-session-button";
export { ExamResultCard } from "./components/exam-result-card";
export { MemoryCard } from "./components/memory-card";
export { CourseStatusLine } from "./components/course-status-line";
export { MockExamStatus } from "./components/mock-exam-status";
export { MockTaskSheet } from "./components/mock-task-sheet";
export { mockExamPath } from "./domain/mock-exam";
export { ProblemFlagControl } from "./components/problem-flag-control";
export { TopicChoiceControls } from "./components/topic-choice-controls";
export { StudyTopicButton } from "./components/start-buttons";
export { TodayCard } from "./components/today-card";
export { topicBadges } from "./domain/plan";
export {
  isTodayMessage,
  MOCK_REVIEW_MESSAGE,
  QUICK_REPLIES,
  sessionLength,
  topicMessageFor,
} from "./domain/today-messages";
export { sessionEndedMessage } from "./schemas";
export type {
  AskedProblem,
  GradedKc,
  GradedPart,
  PartAnswer,
  PartForm,
  PartResult,
  ProblemFlag,
  ProblemView,
  TopicView,
  TutorContext,
} from "./types";
