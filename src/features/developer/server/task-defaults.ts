import "server-only";
import {
  batchCallSettings,
  INGEST_TASK_TEXT,
} from "@/features/ingestion/server";
import {
  TUTORING_TASK_TEXTS,
  briefingCallSettings,
  chapterCaseCallSettings,
  chapterCorrectCallSettings,
  chapterFactsCallSettings,
  chapterPassageCallSettings,
  chapterPlanCallSettings,
  chapterReaderCallSettings,
  chapterSourcesCallSettings,
  chapterWriteCallSettings,
  checkAnswerCallSettings,
  solveCallSettings,
  tryTaskCallSettings,
  cutTopicsCallSettings,
  findPartsCallSettings,
  joinPartsCallSettings,
  listTasksCallSettings,
  matchSolutionsCallSettings,
  placeQuestionsCallSettings,
} from "@/features/tutoring/server";
import type { TaskDefaults } from "@/features/developer/types";
import { AI_TASKS, type AiTask } from "@/lib/ai/models";
import type { StepText } from "@/lib/run-story";

/** The settings each task's calls are made with. A new task adds its own. */
const CALL_SETTINGS: Record<
  AiTask,
  () => { model: string; reasoning: string; instructions: string }
> = {
  ingest: batchCallSettings,
  find_parts: findPartsCallSettings,
  cut_topics: cutTopicsCallSettings,
  list_tasks: listTasksCallSettings,
  join_parts: joinPartsCallSettings,
  place_questions: placeQuestionsCallSettings,
  match_solutions: matchSolutionsCallSettings,
  briefing: briefingCallSettings,
  try_task: tryTaskCallSettings,
  solve: solveCallSettings,
  check_answer: checkAnswerCallSettings,
  chapter_sources: chapterSourcesCallSettings,
  chapter_case: chapterCaseCallSettings,
  chapter_plan: chapterPlanCallSettings,
  chapter_write: chapterWriteCallSettings,
  chapter_reader: chapterReaderCallSettings,
  chapter_facts: chapterFactsCallSettings,
  chapter_correct: chapterCorrectCallSettings,
  chapter_passage: chapterPassageCallSettings,
};

/** What the calls of each task are for. A new task adds its own. */
export const TASK_TEXTS: Record<AiTask, StepText> = {
  ingest: INGEST_TASK_TEXT,
  ...TUTORING_TASK_TEXTS,
};

/** What the app uses for each task when a developer changed nothing. */
export function getTaskDefaults(): TaskDefaults[] {
  return AI_TASKS.map((task) => {
    const { model, reasoning, instructions } = CALL_SETTINGS[task]();
    return { task, modelId: model, effort: reasoning, instructions };
  });
}
