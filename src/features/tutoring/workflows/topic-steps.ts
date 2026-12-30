import "server-only";
import type { ModelMessage } from "ai";
import {
  chapterCaseCallSettings,
  chapterCorrectCallSettings,
  chapterFactsCallSettings,
  chapterPassageCallSettings,
  chapterPlanCallSettings,
  chapterReaderCallSettings,
  chapterSourcesCallSettings,
  chapterWriteCallSettings,
} from "@/features/tutoring/ai/chapter";
import {
  aroundText,
  studentText,
  topicText,
  type ChapterSources,
  type TopicTexts,
} from "@/features/tutoring/ai/topic-messages";
import {
  checkAnswerCallSettings,
  solveCallSettings,
  tryTaskCallSettings,
} from "@/features/tutoring/ai/topic-task";
import {
  chapterFile,
  chapterNotesFile,
  chapterPassages,
  chapterSourcesFile,
  notesSchema,
  splitChapter,
  wordCount,
  type Mark,
} from "@/features/tutoring/domain/chapter";
import { block } from "@/features/tutoring/domain/marked-text";
import {
  chosenPassages,
  contents,
  openDocuments,
  passagesFor,
  passagesOf,
  sheet,
  withoutDocuments,
} from "@/features/tutoring/domain/passages";
import { modeOf } from "@/features/tutoring/domain/plan";
import {
  readCourseFiles,
  readFiles,
  writeCourseFile,
} from "@/features/tutoring/server/course-files";
import { toolResults } from "@/features/tutoring/workflows/topic-tools";
import type { Turn } from "@/features/tutoring/workflows/turn-steps";
import { recordEvent } from "@/features/tracking/server";
import {
  meteredStream,
  RATE_LIMITED_STEP_RETRIES,
} from "@/features/usage/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { allRows } from "@/lib/supabase/all-rows";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/**
 * The steps of `learn-topic.ts`. Each runs on the admin client, since no
 * Student is signed in, and starts with `loadTopic`, which finds the owner
 * every query is scoped to and stops work on a turn that is over.
 */

type TopicSession = {
  id: string;
  owner: string;
  courseId: string;
  topic: string;
  step: string;
};

type Values = {
  step?: "chapter" | "solved";
  working?: boolean;
  progress?: string | null;
  failure?: string | null;
};

/** The session, if it still waits for this turn; notes what it does now. */
async function loadTopic(
  admin: AdminSupabase,
  { sessionId, turn }: Turn,
  values: Values = {},
): Promise<TopicSession | null> {
  const { data, error } = await admin
    .from("sessions")
    .update({ ...values, heartbeat_at: new Date().toISOString() })
    .eq("id", sessionId)
    .eq("turn", turn)
    .eq("working", true)
    .select("id, owner, course_id, topic, step")
    .maybeSingle();
  if (error) failed("Loading the topic's session", error);
  if (!data?.topic || !data.step) return null;
  return {
    id: data.id,
    owner: data.owner,
    courseId: data.course_id,
    topic: data.topic,
    step: data.step,
  };
}

/** The end of the turn's work. */
const done: Values = { working: false, progress: null, failure: null };

const eventOf = ({ id, owner, courseId }: TopicSession) => ({
  studentId: owner,
  courseId,
  run: { kind: "topic" as const, id },
});

const courseOf = ({ courseId, owner }: TopicSession) => ({
  id: courseId,
  owner,
});

async function loadCourse(admin: AdminSupabase, session: TopicSession) {
  const { courseId, owner } = session;
  const [{ outline, map, plan }, chunks] = await Promise.all([
    readCourseFiles(admin, courseId),
    allRows("Loading the chunks", (from, to) =>
      admin
        .from("chunks")
        .select("material_id, page_from, page_to, heading, label, markdown")
        .eq("course_id", courseId)
        .eq("owner", owner)
        .order("material_id")
        .order("position")
        .range(from, to),
    ),
  ]);
  const topic = map?.topics.find(({ id }) => id === session.topic);
  if (!outline || !map || !plan || !topic) return null;
  // What the Student keeps for the end is in nothing that a call is sent.
  const documents = openDocuments(outline, plan.lockedMaterialIds);
  return {
    outline,
    map,
    plan,
    topic,
    documents,
    passages: passagesOf(documents, chunks),
  };
}

/**
 * The task given last. One made from a Material that the Student keeps for the
 * end since then counts as none.
 */
const lastTask = async (
  admin: AdminSupabase,
  session: TopicSession,
  locked: readonly string[],
) => {
  const { data, error } = await admin
    .from("tasks")
    .select("id, text, solution, answer, verdict, mistake, material_ids")
    .eq("course_id", session.courseId)
    .eq("owner", session.owner)
    .eq("topic", session.topic)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) failed("Loading the task", error);
  return data?.material_ids.some((id) => locked.includes(id)) ? null : data;
};

/** The texts about the topic; null when the work is over. */
export async function openTopic(
  run: Turn,
  progress: string,
): Promise<(TopicTexts & { materialIds: string[] }) | null> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run, { progress });
  if (!session) return null;
  const course = await loadCourse(admin, session);
  if (!course) throw new Error("The course of this topic has no plan.");
  const { outline, map, plan, topic, documents, passages } = course;
  const own = passagesFor(topic, outline, passages);
  const used = new Set(
    Object.values(own).flatMap((each) => each.map(({ document }) => document)),
  );
  const tried = await lastTask(admin, session, plan.lockedMaterialIds);
  return {
    materialIds: documents
      .filter(({ id }) => used.has(id))
      .map(({ materialId }) => materialId),
    topic: topicText(topic),
    around: aroundText(map, topic),
    student: studentText(
      plan,
      topic,
      // A right answer says nothing about what the chapter has to clear up.
      tried?.verdict === "correct" ? null : tried,
    ),
    numbered: sheet([...own.lecture, ...own.exercises], { ids: true }),
    lecture: sheet(own.lecture),
    exercises: sheet(own.exercises, { most: 12_000 }),
    solutions: sheet(own.solutions, { most: 20_000 }),
    contents: contents(outline, documents),
    brief: modeOf(plan, topic) === "briefly",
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
  chapter_sources: chapterSourcesCallSettings,
  chapter_case: chapterCaseCallSettings,
  chapter_plan: chapterPlanCallSettings,
  chapter_write: chapterWriteCallSettings,
  chapter_reader: chapterReaderCallSettings,
  chapter_facts: chapterFactsCallSettings,
  chapter_correct: chapterCorrectCallSettings,
  chapter_passage: chapterPassageCallSettings,
};
export type TopicTask = keyof typeof CALLS;

/** One model call of a topic's work, and the tools it asked for. */
export async function callStep(
  run: Turn,
  task: TopicTask,
  messages: ModelMessage[],
  progress?: string,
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
        run: { kind: "topic", id: session.id },
        callFailed: (error) => {
          throw new CallFailed(String(error), { cause: error });
        },
      },
      { ...CALLS[task](), messages },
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
  const results = await toolResults(
    reply,
    async () => (await loadCourse(admin, session))?.passages ?? [],
    startedAt,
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

/** Gives the Student a task that was solved before. */
export async function giveTask(
  run: Turn,
  task: {
    text: string;
    source: string;
    solution: string;
    materialIds: string[];
  },
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run);
  if (!session) return;
  // A step that runs twice finds the task already there.
  const given = await lastTask(admin, session, []);
  if (given?.text !== task.text || given.answer !== null) {
    const { error } = await admin.from("tasks").insert({
      course_id: session.courseId,
      owner: session.owner,
      topic: session.topic,
      kind: "try",
      text: task.text,
      source: task.source || null,
      material_ids: task.materialIds,
      solution: task.solution,
    });
    if (error) failed("Storing the task", error);
  }
  await loadTopic(admin, run, done);
  await recordEvent(admin, {
    ...eventOf(session),
    type: "task_given",
    // Never the solution: the Student may read their events.
    data: { topic: session.topic, text: task.text, source: task.source },
  });
}

export type AnsweredTask = {
  id: string;
  text: string;
  solution: string;
  answer: string;
};

/** The answer that waits for its verdict. */
export async function loadAnswer(run: Turn): Promise<AnsweredTask | null> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run, {
    progress: "Checking your answer",
  });
  const course = session && (await loadCourse(admin, session));
  const task =
    course && (await lastTask(admin, session, course.plan.lockedMaterialIds));
  return task?.answer ? { ...task, answer: task.answer } : null;
}

export type Verdict = {
  verdict: "correct" | "wrong" | "unclear";
  mistake: string;
  feedback: string;
};

/**
 * Stores the verdict. A right answer finishes the topic; otherwise the same
 * turn goes on with the chapter. An answer that could not be judged for sure
 * counts as not solved.
 */
export async function storeVerdict(
  run: Turn,
  taskId: string,
  { verdict, mistake, feedback }: Verdict,
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run);
  if (!session) return;
  const { error } = await admin
    .from("tasks")
    .update({ verdict, mistake: mistake || null, feedback })
    .eq("id", taskId)
    .eq("owner", session.owner);
  if (error) failed("Storing the verdict", error);
  await loadTopic(
    admin,
    run,
    verdict === "correct" ? { ...done, step: "solved" } : { step: "chapter" },
  );
  await recordEvent(admin, {
    ...eventOf(session),
    type: "answer_checked",
    // Nor the mistake, which can give it away.
    data: { topic: session.topic, verdict, feedback },
  });
}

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
  const course = session && (await loadCourse(admin, session));
  if (!session || !course) return null;
  const { outline, topic, passages } = course;
  const own = passagesFor(topic, outline, passages);
  const chosen = chosenPassages(block(choice, "USE"), passages);
  const hasChoice = chosen.core.length > 0;
  const reminder = sheet(chosen.reminder);
  const sources: ChapterSources = {
    pages: [
      sheet(hasChoice ? [...chosen.core, ...chosen.example] : own.lecture),
      ...(reminder ? [`FROM EARLIER TOPICS\n${reminder}`] : []),
    ].join("\n\n"),
    exercises: sheet(hasChoice ? chosen.exercise : own.exercises, {
      most: 12_000,
    }),
    missing: block(choice, "MISSING"),
  };
  await writeCourseFile(
    admin,
    courseOf(session),
    chapterSourcesFile(session.topic),
    sources.pages,
  );
  return sources;
}

export async function storeChapter(run: Turn, chapter: string): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run);
  if (!session) return;
  await writeCourseFile(
    admin,
    courseOf(session),
    chapterFile(session.topic),
    chapter,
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
} | null> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run);
  if (!session) return null;
  const names = [
    chapterFile(session.topic),
    chapterSourcesFile(session.topic),
  ] as const;
  const [files, { outline, plan }] = await Promise.all([
    readFiles(admin, session.courseId, [...names]),
    readCourseFiles(admin, session.courseId),
  ]);
  const [chapter, pages] = names.map((name) => files[name]);
  if (chapter === undefined) return null;
  // The pages were chosen under the plan of that time.
  const kept = (outline?.documents ?? [])
    .filter(({ materialId }) => plan?.lockedMaterialIds.includes(materialId))
    .map(({ name }) => name);
  return { chapter, pages: withoutDocuments(pages ?? "", kept) };
}

/** Puts the new passage into the chapter, with the reply beside it. */
export async function storePassage(
  run: Turn,
  { passage, mark, note }: MarkedPassage,
  { replacement, reply }: { replacement: string | null; reply: string },
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run);
  if (!session) return;
  const chapterName = chapterFile(session.topic);
  const notesName = chapterNotesFile(session.topic);
  const files = await readFiles(admin, session.courseId, [
    chapterName,
    notesName,
  ]);
  const passages = splitChapter(files[chapterName] ?? "");
  const index = passages.indexOf(passage);
  // A step that runs twice finds the passage already changed.
  if (index !== -1) {
    const parts = replacement ? splitChapter(replacement) : [passage];
    const now = parts[0] ?? passage;
    const notes = notesSchema.parse(JSON.parse(files[notesName] ?? "[]"));
    const added = {
      passage: now,
      mark,
      note,
      reply,
      changed: parts.join("\n\n") !== passage,
    };
    // One that stopped before it changed the chapter finds its note stored.
    const stored = notes.some(
      (each) =>
        each.passage === now && each.note === note && each.reply === reply,
    );
    if (!stored) {
      await writeCourseFile(
        admin,
        courseOf(session),
        notesName,
        JSON.stringify(
          [
            ...notes.map((each) =>
              each.passage === passage ? { ...each, passage: now } : each,
            ),
            added,
          ],
          null,
          1,
        ),
      );
    }
    await writeCourseFile(
      admin,
      courseOf(session),
      chapterName,
      passages.toSpliced(index, 1, ...parts).join("\n\n"),
    );
  }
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
