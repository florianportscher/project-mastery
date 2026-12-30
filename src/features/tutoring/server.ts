// Public API of the tutoring feature for server code only.
import "server-only";

export { briefingCallSettings } from "./ai/briefing";
export {
  chapterCaseCallSettings,
  chapterCorrectCallSettings,
  chapterFactsCallSettings,
  chapterPassageCallSettings,
  chapterPlanCallSettings,
  chapterReaderCallSettings,
  chapterSourcesCallSettings,
  chapterWriteCallSettings,
} from "./ai/chapter";
export {
  mapGapsCallSettings,
  mapJoinCallSettings,
  mapPartCallSettings,
  mapTasksCallSettings,
} from "./ai/course-map";
export { outlineCallSettings } from "./ai/outline";
export {
  checkAnswerCallSettings,
  solveCallSettings,
  tryTaskCallSettings,
} from "./ai/topic-task";
export {
  attemptsOf,
  preparationStory,
  type Attempt,
} from "./domain/preparation-story";
export { namesSent } from "./domain/preparation-calls";
export { topicOrigin, type TopicOrigin } from "./domain/topic-origin";
export { TUTORING_TASK_TEXTS } from "./domain/task-texts";
export {
  topicsByMaterial,
  type MaterialTopics,
} from "./domain/topics-by-material";
export type { Topic } from "./domain/course-map";
export { readCourseFiles } from "./server/course-files";
export { getStudyState } from "./server/study";
export { getTopicState } from "./server/topic";
