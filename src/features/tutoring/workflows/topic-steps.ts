import "server-only";
import { createHash } from "node:crypto";
import type { ModelMessage } from "ai";
import { z } from "zod";
import {
  chapterCorrectCallSettings,
  chapterFactsCallSettings,
  chapterPassageCallSettings,
  chapterPlanCallSettings,
  chapterReaderCallSettings,
  chapterSourcesCallSettings,
  chapterWriteCallSettings,
} from "@/features/tutoring/ai/chapter";
import {
  checkExplanationCallSettings,
  nextTaskCallSettings,
} from "@/features/tutoring/ai/after-chapter";
import {
  aroundText,
  doneText,
  studentText,
  topicText,
  type ChapterSources,
  type TopicTexts,
} from "@/features/tutoring/ai/topic-messages";
import { answerQuestionCallSettings } from "@/features/tutoring/ai/question";
import {
  checkAnswerCallSettings,
  solveCallSettings,
  tryTaskCallSettings,
} from "@/features/tutoring/ai/topic-task";
import {
  chapterChoiceFile,
  chapterFile,
  chapterNotesFile,
  chapterPassages,
  chapterSourcesFile,
  notesSchema,
  splitChapter,
  wordCount,
  type Mark,
} from "@/features/tutoring/domain/chapter";
import {
  canBeOverview,
  chapterGuideFile,
  readGuide,
  type ChapterGuide,
} from "@/features/tutoring/domain/chapter-guide";
import { type TopicFigures } from "@/features/tutoring/domain/figures";
import { block } from "@/features/tutoring/domain/marked-text";
import {
  closedPages,
  MAP_FILE,
  taskMaterialIds,
} from "@/features/tutoring/domain/course-map";
import {
  chosenPassages,
  contents,
  passagesFor,
  sheet,
  withoutPages,
} from "@/features/tutoring/domain/passages";
import { modeOf } from "@/features/tutoring/domain/plan";
import {
  mapOf,
  PLAN_FILE,
  planOf,
  readFiles,
  rewriteCourseFiles,
  writeCourseFile,
} from "@/features/tutoring/server/course-files";
import { withLaterMoves } from "@/features/tutoring/server/moved-pages";
import {
  topicFigures,
  withPictures,
  type PagePicture,
} from "@/features/tutoring/workflows/page-pictures";
import {
  courseOf,
  done,
  eventOf,
  lastTask,
  loadCourse,
  loadTopic,
  openTask,
  topicTasks,
} from "@/features/tutoring/workflows/topic-loading";
import { toolResults } from "@/features/tutoring/workflows/topic-tools";
import type { Turn } from "@/features/tutoring/workflows/turn-steps";
import { recordEvent } from "@/features/tracking/server";
import {
  isTaskOn,
  meteredStream,
  RATE_LIMITED_STEP_RETRIES,
} from "@/features/usage/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The steps of `learn-topic.ts`. Each runs on the admin client, since no
 * Student is signed in, and starts with `loadTopic`, which finds the owner
 * every query is scoped to and stops work on a turn that is over.
 */

/** The texts about the topic; null when the work is over. */
export async function openTopic(
  run: Turn,
  progress: string,
): Promise<
  | (TopicTexts & {
      materialIds: string[];
      figures: TopicFigures;
      readAt: string;
      /** Whether a new task is due, after the chapter. */
      isPractising: boolean;
      /**
       * What else a kept choice of passages depends on: the Materials, since a
       * new version of a file is another one, and since when an exam is kept
       * for the end, since a call before that may have read it.
       */
      asOf: Array<string | null>;
      /** Whether a call looks for false statements in a chapter. */
      checksFacts: boolean;
    })
  | null
> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run, { progress });
  if (!session) return null;
  const readAt = new Date().toISOString();
  const course = await loadCourse(admin, session);
  if (!course) throw new Error("The course of this topic has no plan.");
  const { map, relevant, aside, plan, topic, documents, passages } = course;
  const own = passagesFor(topic, relevant, passages);
  const chapterName = chapterFile(topic.id);
  const guideName = chapterGuideFile(topic.id);
  const [tasks, { [chapterName]: chapter, [guideName]: guide }, checksFacts] =
    await Promise.all([
      topicTasks(admin, session, course),
      readFiles(admin, session.courseId, [chapterName, guideName]),
      isTaskOn(admin, session.owner, "chapter_facts"),
    ]);
  // A new one that waits for its first answer says nothing yet.
  const tried = tasks.findLast(
    ({ kind, answer, earlier, given_up_at }) =>
      kind === "try" ||
      (kind === "practise" && (answer || earlier.length > 0 || given_up_at)),
  );
  return {
    readAt,
    isPractising: session.step !== "try",
    checksFacts,
    asOf: [
      plan.keptSince,
      ...map.documents.map(({ materialId }) => materialId),
    ],
    done: doneText(tasks),
    chapter: chapter ?? "",
    materialIds: taskMaterialIds(map, [...own.exercises, ...own.solutions]),
    figures: await topicFigures(admin, session, own, documents, {
      passages,
      questions: map.questions,
    }),
    topic: topicText(relevant, topic),
    around: aroundText(map, topic),
    student: studentText(
      plan,
      topic,
      // A right answer says nothing about what the chapter has to clear up.
      !tried || tried.verdict === "correct"
        ? null
        : {
            ...tried,
            answer: tried.answer ?? tried.earlier.at(-1)?.answer ?? null,
          },
    ),
    studentBefore: studentText(plan, topic, null),
    numbered: sheet(own.lecture, { ids: true }),
    numberedExercises: sheet(own.exercises, { ids: true, most: 12_000 }),
    lecture: sheet(own.lecture),
    exercises: sheet(own.exercises, { most: 12_000 }),
    solutions: sheet(own.solutions, { most: 20_000 }),
    contents: contents(map, plan.keptParts, aside),
    brief: modeOf(plan, topic) === "briefly",
    mayBeOverview: canBeOverview(relevant, topic.id),
    questions: readGuide(guide)?.questions ?? [],
  };
}

class CallFailed extends Error {}

/** What one call came to. */
export type CallResult =
  | { kind: "text"; text: string; messages: ModelMessage[] }
  /** It used tools, whose results it has to see. */
  | { kind: "tools"; messages: ModelMessage[] }
  /** The call failed or was cut off. */
  | { kind: "useless" }
  | { kind: "limit"; reason: string }
  | { kind: "gone" };

const CALLS = {
  try_task: tryTaskCallSettings,
  solve: solveCallSettings,
  check_answer: checkAnswerCallSettings,
  check_explanation: checkExplanationCallSettings,
  next_task: nextTaskCallSettings,
  chapter_sources: chapterSourcesCallSettings,
  chapter_plan: chapterPlanCallSettings,
  chapter_write: chapterWriteCallSettings,
  chapter_reader: chapterReaderCallSettings,
  chapter_facts: chapterFactsCallSettings,
  chapter_correct: chapterCorrectCallSettings,
  chapter_passage: chapterPassageCallSettings,
  answer_question: answerQuestionCallSettings,
};
export type TopicTask = keyof typeof CALLS;

/** One model call of a topic's work, and the tools it asked for. */
export async function callStep(
  run: Turn,
  task: TopicTask,
  messages: ModelMessage[],
  {
    progress,
    pictures = [],
  }: { progress?: string; pictures?: PagePicture[] } = {},
): Promise<CallResult> {
  "use step";
  const startedAt = Date.now();
  const admin = createAdminClient();
  const session = await loadTopic(admin, run, progress ? { progress } : {});
  if (!session) return { kind: "gone" };
  let result: Awaited<ReturnType<typeof meteredStream>>;
  try {
    result = await meteredStream(
      admin,
      {
        studentId: session.owner,
        task,
        courseId: session.courseId,
        run: eventOf(session).run,
        callFailed: (error) => {
          throw new CallFailed(String(error), { cause: error });
        },
      },
      {
        ...CALLS[task](),
        messages: await withPictures(admin, session, messages, pictures),
      },
    );
  } catch (error) {
    if (!(error instanceof CallFailed)) throw error;
    console.error(`The ${task} call failed:`, error);
    return { kind: "useless" };
  }
  if (!result.ok) return { kind: "limit", reason: result.reason };
  const { reply } = result;
  const answered = [...messages, ...reply.response.messages];
  if (reply.finishReason === "length") return { kind: "useless" };
  if (reply.toolCalls.length === 0) {
    return { kind: "text", text: reply.text.trim(), messages: answered };
  }
  // Asked anew for each call: a task may have been begun meanwhile.
  const withSolutions =
    session.kind === "question" &&
    !(await openTask(admin, session, await lastTask(admin, session)));
  const results = await toolResults(
    reply,
    async () => (await loadCourse(admin, session))?.passages ?? [],
    startedAt,
    { withSolutions },
  );
  return {
    kind: "tools",
    messages: [
      ...answered,
      ...(results.length > 0
        ? [{ role: "tool" as const, content: results }]
        : []),
    ],
  };
}
callStep.maxRetries = RATE_LIMITED_STEP_RETRIES;

/**
 * Keeps which passages the chapter will rest on, chosen while the Student
 * still tries the first task. `about` tells what the choice was made from.
 */
export async function keepChoice(
  run: Turn,
  about: string,
  choice: string,
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run);
  if (!session) return;
  await writeCourseFile(
    admin,
    courseOf(session),
    chapterChoiceFile(session.topic),
    JSON.stringify({ about: digest(about), choice }),
  );
}

/** That choice, unless the Materials or the plan have changed since. */
export async function keptChoice(
  run: Turn,
  about: string,
): Promise<string | null> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run);
  if (!session) return null;
  const name = chapterChoiceFile(session.topic);
  const { [name]: content } = await readFiles(admin, session.courseId, [name]);
  if (content === undefined) return null;
  const kept = keptChoiceSchema.parse(JSON.parse(content));
  return kept.about === digest(about) ? kept.choice : null;
}

const keptChoiceSchema = z.object({ about: z.string(), choice: z.string() });

const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");

/**
 * The passages a call chose for the chapter, word for word. When it chose
 * nothing usable, the ones that the map names.
 */
export async function takeSources(
  run: Turn,
  choice: string,
): Promise<ChapterSources | null> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run);
  if (!session) return null;
  let sources: ChapterSources | null = null;
  await rewriteCourseFiles(
    admin,
    courseOf(session),
    { names: [MAP_FILE] },
    async () => {
      const course = await loadCourse(admin, session);
      sources = course && sourcesOf(course, choice);
      return sources && { [chapterSourcesFile(session.topic)]: sources.pages };
    },
  );
  return sources;
}

function sourcesOf(
  {
    map,
    relevant,
    topic,
    passages,
  }: NonNullable<Awaited<ReturnType<typeof loadCourse>>>,
  choice: string,
): ChapterSources {
  const own = passagesFor(topic, relevant, passages);
  const chosen = chosenPassages(block(choice, "USE"), passages);
  const hasChoice = chosen.core.length > 0;
  const reminder = sheet(chosen.reminder);
  return {
    pages: [
      sheet(hasChoice ? [...chosen.core, ...chosen.example] : own.lecture),
      ...(reminder ? [`FROM EARLIER TOPICS\n${reminder}`] : []),
    ].join("\n\n"),
    exercises: sheet(hasChoice ? chosen.exercise : own.exercises, {
      most: 12_000,
    }),
    missing: block(choice, "MISSING"),
    moves: map.moves?.length ?? 0,
  };
}

/**
 * Stores the chapter, which names pages as they were after `moves` moves, and
 * beside it what its plan decided for explaining it.
 */
export async function storeChapter(
  run: Turn,
  chapter: string,
  moves: number,
  guide: ChapterGuide,
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run);
  if (!session) return;
  await rewriteCourseFiles(
    admin,
    courseOf(session),
    { names: [MAP_FILE] },
    async (files) => {
      const map = mapOf(files[MAP_FILE]);
      return {
        [chapterFile(session.topic)]: map
          ? withLaterMoves(chapter, map, moves)
          : chapter,
        [chapterGuideFile(session.topic)]: JSON.stringify(guide),
      };
    },
  );
  await loadTopic(admin, run, done);
  await recordEvent(admin, {
    ...eventOf(session),
    type: "chapter_written",
    data: {
      topic: session.topic,
      words: wordCount(chapter),
      uncertain: chapterPassages(chapter).filter(({ uncertain }) => uncertain)
        .length,
    },
  });
}

export type MarkedPassage = { passage: string; mark: Mark; note: string };

/** The chapter with what it rests on, to change one passage of it. */
export async function openChapter(run: Turn): Promise<{
  chapter: string;
  pages: string;
  /** How many moves the map had made. */
  moves: number;
} | null> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run);
  if (!session) return null;
  const chapterName = chapterFile(session.topic);
  const sourcesName = chapterSourcesFile(session.topic);
  // In one read, so that the chapter and the map are of the same moment.
  const files = await readFiles(admin, session.courseId, [
    chapterName,
    sourcesName,
    MAP_FILE,
    PLAN_FILE,
  ]);
  const chapter = files[chapterName];
  const [map, plan] = [mapOf(files[MAP_FILE]), planOf(files[PLAN_FILE])];
  if (chapter === undefined || !map || !plan) return null;
  return {
    chapter,
    // The pages were chosen under the plan of that time.
    pages: withoutPages(
      files[sourcesName] ?? "",
      closedPages(map, plan.keptParts),
    ),
    moves: map.moves?.length ?? 0,
  };
}

/** Puts the new passage into the chapter, with the reply beside it. */
export async function storePassage(
  run: Turn,
  { mark, note, ...marked }: MarkedPassage,
  answer: { replacement: string | null; reply: string; moves: number },
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run);
  if (!session) return;
  const chapterName = chapterFile(session.topic);
  const notesName = chapterNotesFile(session.topic);
  const { reply } = answer;
  let { passage } = marked;
  let { replacement } = answer;
  await rewriteCourseFiles(
    admin,
    courseOf(session),
    { names: [chapterName, notesName, MAP_FILE] },
    async (files) => {
      const map = mapOf(files[MAP_FILE]);
      const asNow = (text: string) =>
        map ? withLaterMoves(text, map, answer.moves) : text;
      passage = asNow(marked.passage);
      replacement = answer.replacement && asNow(answer.replacement);
      const passages = splitChapter(files[chapterName] ?? "");
      const index = passages.indexOf(passage);
      const notes = notesSchema.parse(JSON.parse(files[notesName] ?? "[]"));
      // The note and the chapter are written together, so a step that runs
      // twice finds the note of its turn once both are done.
      if (notes.some(({ turn }) => turn === run.turn)) return null;
      // An update moved its pages before it was read. The Student can mark it
      // again, which is better than an answer that nobody sees.
      if (index === -1) throw new Error("The marked passage has changed.");
      const parts = replacement ? splitChapter(replacement) : [passage];
      const now = parts[0] ?? passage;
      const added = {
        passage: now,
        mark,
        note,
        reply,
        changed: parts.join("\n\n") !== passage,
        turn: run.turn,
      };
      return {
        [notesName]: JSON.stringify(
          [
            ...notes.map((each) =>
              each.passage === passage ? { ...each, passage: now } : each,
            ),
            added,
          ],
          null,
          1,
        ),
        [chapterName]: passages.toSpliced(index, 1, ...parts).join("\n\n"),
      };
    },
  );
  await loadTopic(admin, run, done);
  await recordEvent(admin, {
    ...eventOf(session),
    type: "passage_answered",
    data: { topic: session.topic, before: passage, after: replacement, reply },
  });
}

/** Ends the turn with a reason for the Student. */
export async function failTopic(run: Turn, reason: string): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run, { ...done, failure: reason });
  if (!session) return;
  await recordEvent(admin, {
    ...eventOf(session),
    type: "topic_failed",
    data: { topic: session.topic, reason },
  });
}
