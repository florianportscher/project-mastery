// Public API of the tutoring feature for server code only.
import "server-only";

export {
  checkExplanationCallSettings,
  nextTaskCallSettings,
} from "./ai/after-chapter";
export { answerQuestionCallSettings } from "./ai/question";
export { briefingCallSettings } from "./ai/briefing";
export {
  chapterCorrectCallSettings,
  chapterFactsCallSettings,
  chapterPassageCallSettings,
  chapterPlanCallSettings,
  chapterReaderCallSettings,
  chapterSourcesCallSettings,
  chapterWriteCallSettings,
} from "./ai/chapter";
export {
  cutTopicsCallSettings,
  findPartsCallSettings,
  gradeExercisesCallSettings,
  groupExercisesCallSettings,
  joinPartsCallSettings,
  listTasksCallSettings,
  matchSolutionsCallSettings,
  placeQuestionsCallSettings,
} from "./ai/preparation";
export {
  checkAnswerCallSettings,
  solveCallSettings,
  tryTaskCallSettings,
} from "./ai/topic-task";
export {
  attemptsOf,
  isWithin,
  preparationStory,
  type Attempt,
} from "./domain/preparation-story";
export { tutoringStory } from "./domain/session-story";
export { tutoringTaskText } from "./domain/topic-story";
export { namesSent } from "./domain/preparation-calls";
export { TUTORING_TASK_TEXTS } from "./domain/task-texts";
export {
  topicsByMaterial,
  type MaterialTopics,
} from "./domain/topics-by-material";
export type { CourseMap } from "./domain/course-map";
export { openPassages } from "./domain/passages";
export { readCourseFiles } from "./server/course-files";
export { loadChunks } from "./server/passages";
export { getPreparationState, getStudyState } from "./server/study";
export { getTopicState } from "./server/topic";
