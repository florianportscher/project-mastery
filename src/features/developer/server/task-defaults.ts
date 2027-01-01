import "server-only";
import type { Output, streamText, ToolSet } from "ai";
import {
  batchCallSettings,
  INGEST_TASK_TEXT,
} from "@/features/ingestion/server";
import { DICTATION_TASK_TEXT } from "@/features/dictation/server";
import {
  TUTORING_TASK_TEXTS,
  answerQuestionCallSettings,
  briefingCallSettings,
  chapterCorrectCallSettings,
  chapterFactsCallSettings,
  chapterPassageCallSettings,
  chapterPlanCallSettings,
  chapterReaderCallSettings,
  chapterSourcesCallSettings,
  chapterWriteCallSettings,
  checkAnswerCallSettings,
  checkExplanationCallSettings,
  nextTaskCallSettings,
  solveCallSettings,
  tryTaskCallSettings,
  cutTopicsCallSettings,
  findPartsCallSettings,
  gradeExercisesCallSettings,
  groupExercisesCallSettings,
  joinPartsCallSettings,
  listTasksCallSettings,
  matchSolutionsCallSettings,
  placeQuestionsCallSettings,
} from "@/features/tutoring/server";
import type { TaskDefaults } from "@/features/developer/types";
import {
  AI_TASKS,
  isOptional,
  OPTIONAL_TASKS,
  type AiTask,
} from "@/lib/ai/models";
import type { StepText } from "@/lib/run-story";

type CallSettings = {
  model: string;
  reasoning: NonNullable<Parameters<typeof streamText>[0]["reasoning"]>;
  maxOutputTokens: number;
  instructions: string;
  output?: Output.Output<unknown, unknown, unknown>;
  tools?: ToolSet;
};

/**
 * The settings each task's calls are made with. A new task adds its own. The
 * agent CLI sends single calls with them (`tools/agent/try.ts`).
 */
export const CALL_SETTINGS: Record<AiTask, () => CallSettings> = {
  ingest: batchCallSettings,
  find_parts: findPartsCallSettings,
  cut_topics: cutTopicsCallSettings,
  list_tasks: listTasksCallSettings,
  join_parts: joinPartsCallSettings,
  place_questions: placeQuestionsCallSettings,
  group_exercises: groupExercisesCallSettings,
  grade_exercises: gradeExercisesCallSettings,
  match_solutions: matchSolutionsCallSettings,
  briefing: briefingCallSettings,
  try_task: tryTaskCallSettings,
  solve: solveCallSettings,
  check_answer: checkAnswerCallSettings,
  chapter_sources: chapterSourcesCallSettings,
  chapter_plan: chapterPlanCallSettings,
  chapter_write: chapterWriteCallSettings,
  chapter_reader: chapterReaderCallSettings,
  chapter_facts: chapterFactsCallSettings,
  chapter_correct: chapterCorrectCallSettings,
  chapter_passage: chapterPassageCallSettings,
  answer_question: answerQuestionCallSettings,
  check_explanation: checkExplanationCallSettings,
  next_task: nextTaskCallSettings,
};

/** What the calls of each task are for. A new task adds its own. */
export const TASK_TEXTS: Record<AiTask | "transcribe", StepText> = {
  ingest: INGEST_TASK_TEXT,
  ...TUTORING_TASK_TEXTS,
  transcribe: DICTATION_TASK_TEXT,
};

/** What the app uses for each task when a developer changed nothing. */
export function getTaskDefaults(): TaskDefaults[] {
  return AI_TASKS.map((task) => {
    const { model, reasoning, instructions } = CALL_SETTINGS[task]();
    return {
      task,
      modelId: model,
      effort: reasoning,
      instructions,
      enabled: isOptional(task) ? OPTIONAL_TASKS[task] : null,
    };
  });
}
