import "server-only";
import { getAiEnv } from "./env";
import { routeToMockModels } from "./mock-provider";

/** The model of every call but dictation, resolved through AI Gateway. */
export const MODEL = "meta/muse-ember-1.1";

/**
 * What a Student says, as text (docs/agents/notes/dictation.md). No kind of
 * AI work below: it has no prompt, no effort and no tokens.
 */
export const TRANSCRIPTION_MODEL = "microsoft/mai-transcribe-2.5";

/**
 * The kinds of AI work (ADR 0005). Feature code asks for a task through
 * `aiTask`, never for a model id. A new kind of work is a new task here, so
 * its spend, its settings and its mock are its own.
 */
export const AI_TASKS = [
  /** Vision: page images of a Material to labeled markdown units. */
  "ingest",
  /** The lectures, sheets and exams in one Material. */
  "find_parts",
  /** A lecture or a chapter, divided into topics. */
  "cut_topics",
  /** The questions of an exam, a sheet or the exercises of a lecture. */
  "list_tasks",
  /** The order of all lectures, what is taught twice and what is announced. */
  "join_parts",
  /** The topic that each question of one exam or sheet tests. */
  "place_questions",
  /** The groups of all exercises, by their sort. */
  "group_exercises",
  /** How much each exercise counts. */
  "grade_exercises",
  /** The questions that a document of printed solutions answers. */
  "match_solutions",
  /** One reply of the tutor while the Student plans their Course. */
  "briefing",
  /** The task a Student tries before the chapter on a topic. */
  "try_task",
  /** The solution of a task, before the Student sees it. */
  "solve",
  /** The verdict on an answer, and what the Student reads about it. */
  "check_answer",
  /** The passages of the Materials that a chapter rests on. */
  "chapter_sources",
  /** Everything a chapter says, thought out and calculated. */
  "chapter_plan",
  /** The plan as a chapter, and its second version. */
  "chapter_write",
  /** Where this Student would get stuck in a chapter. */
  "chapter_reader",
  /** False statements in a chapter. */
  "chapter_facts",
  /** Repairs of single passages of a chapter. */
  "chapter_correct",
  /** The passage a Student marked, changed or defended. */
  "chapter_passage",
  /** One reply to what a Student asks about a topic. */
  "answer_question",
  /** What a Student explained from memory, judged and asked further. */
  "check_explanation",
  /** A new task after the chapter, unlike what the Student has seen. */
  "next_task",
] as const;

export type AiTask = (typeof AI_TASKS)[number];

/**
 * The tasks that the app can do without, and whether they run when a developer
 * has set nothing. The check of a chapter's facts waits for a better model:
 * this one finds few of its own errors, for a third of the chapter's price.
 */
export const OPTIONAL_TASKS = { chapter_facts: false } as const satisfies {
  [task in AiTask]?: boolean;
};
export type OptionalTask = keyof typeof OPTIONAL_TASKS;
export const isOptional = (task: string): task is OptionalTask =>
  Object.hasOwn(OPTIONAL_TASKS, task);

/**
 * Retries per call for retryable errors such as `429` from rate limits. The
 * AI SDK backs off exponentially and honors `retry-after`.
 */
const AI_MAX_RETRIES = 3;

/**
 * Call settings for one AI task: model, retries and Gateway tags. Spread it
 * into every AI SDK call so each call is configured the same way:
 *
 *   streamText({ ...aiTask("ingest"), instructions, messages })
 */
export const aiTask = (task: AiTask) => callSettings(MODEL, task);

/** The same for `transcribe`. */
export const transcriptionCall = () =>
  callSettings(TRANSCRIPTION_MODEL, "transcribe");

function callSettings(model: string, task: AiTask | "transcribe") {
  if (getAiEnv().AI_PROVIDER === "mock") routeToMockModels();
  return {
    model,
    maxRetries: AI_MAX_RETRIES,
    providerOptions: {
      gateway: {
        // Groups the Gateway's spend reports by task.
        tags: [`task:${task}`],
        // Only providers that keep nothing of what they are sent. A call is
        // refused when there is none, or when the credit is only the free one.
        zeroDataRetention: true,
      },
    },
  };
}
