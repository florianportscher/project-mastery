import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import {
  MAP_FILE,
  type CourseMap,
} from "@/features/tutoring/domain/course-map";
import type { AiTask } from "@/lib/ai/models";
import { useMockModels } from "@/lib/ai/testing";
import { fakeSupabase, type FakeRow } from "@/lib/supabase/testing";

/** Test helpers of the tutoring feature: its tables and canned answers. */

export const STUDENT = "11111111-1111-1111-1111-111111111111";
export const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";
export const SCRIPT = "aaaaaaaa-0000-4000-8000-000000000001";
export const EXAM = "aaaaaaaa-0000-4000-8000-000000000002";
export const SESSION = "aaaaaaaa-5000-4000-8000-000000000001";

type Table =
  | "courses"
  | "materials"
  | "chunks"
  | "course_files"
  | "preparations"
  | "sessions"
  | "tasks"
  | "material_pages"
  | "ai_usage"
  | "ai_call_contents"
  | "ai_task_settings"
  | "profiles"
  | "events";

/**
 * A Course with a parsed script and old exam. `owner` is the signed-in
 * Student whose rows alone are visible; without it, everything is, as for the
 * admin client of a workflow.
 */
export function createTutoringDb({ owner }: { owner?: string } = {}) {
  const now = () => new Date().toISOString();
  const own = owner ? { owner } : {};
  const material = (id: string, name: string, position: number) => ({
    id,
    owner: STUDENT,
    course_id: COURSE,
    name,
    position,
    parse_status: "parsed",
    heartbeat_at: now(),
    replaces_id: null as string | null,
    storage_path: `${STUDENT}/${COURSE}/${id}`,
  });
  const chunk = (materialId: string, position: number, over: FakeRow) => ({
    id: `${materialId}-${position}`,
    owner: STUDENT,
    course_id: COURSE,
    material_id: materialId,
    position,
    heading: null,
    label: "content",
    ...over,
  });
  return fakeSupabase<Table>({
    // The fake's Storage lets this user read their folder, the admin's too.
    userId: owner ?? STUDENT,
    canAccess: owner ? (_table, row) => row.owner === owner : undefined,
    tables: {
      courses: [{ id: COURSE, owner: STUDENT, name: "Statistics" }],
      materials: [
        material(SCRIPT, "Script", 0),
        material(EXAM, "Exam 2025", 1),
      ],
      chunks: [
        chunk(SCRIPT, 0, {
          page_from: 1,
          page_to: 2,
          heading: "1 Mean",
          markdown: "The mean is $\\bar x$.",
        }),
        chunk(SCRIPT, 1, {
          page_from: 30,
          page_to: 30,
          heading: "2 Variance",
          markdown: "The variance.",
        }),
        chunk(EXAM, 0, {
          page_from: 1,
          page_to: 1,
          label: "exercise",
          markdown: "Problem 1 (10 points)",
        }),
      ],
      course_files: [],
      preparations: [],
      sessions: [],
      tasks: [],
      material_pages: [],
      ai_usage: [],
      ai_call_contents: [],
      ai_task_settings: [],
      profiles: [],
      events: [],
    },
    functions: {
      store_course_files: ({ course, files, seen, folder }, tables) => {
        const known = seen as Record<string, string | null>;
        const rows = () =>
          tables.course_files.filter((row) => row.course_id === course);
        const isChanged =
          Object.entries(known).some(
            ([name, content]) =>
              (rows().find((row) => row.name === name)?.content ?? null) !==
              content,
          ) ||
          rows().some(
            ({ name }) =>
              folder &&
              String(name).startsWith(String(folder)) &&
              !(String(name) in known),
          );
        if (isChanged) return false;
        for (const [name, content] of Object.entries(files as object)) {
          const row = rows().find((each) => each.name === name);
          if (row) row.content = content;
          else
            tables.course_files.push({
              course_id: course,
              owner: STUDENT,
              name,
              content,
            });
        }
        return true;
      },
      given_up_solution: ({ task_id }, tables) =>
        tables.tasks.find(
          ({ id, given_up_at }) => id === task_id && given_up_at,
        )?.solution ?? null,
    },
    foreignKeys: { ai_task_settings: { owner: "profiles" } },
    primaryKeys: {
      course_files: ["course_id", "name"],
      preparations: ["course_id"],
      // One briefing for each Course, and one session for each topic.
      sessions: ["course_id", "kind", "topic"],
    },
    defaults: {
      ai_usage: () => ({ created_at: now() }),
      events: () => ({ ...own, created_at: now() }),
      preparations: () => ({
        ...own,
        status: "running",
        progress: null,
        failure: null,
        attempt: 1,
        heartbeat_at: now(),
        material_ids: null,
      }),
      sessions: () => ({
        ...own,
        turn: 1,
        working: true,
        heartbeat_at: now(),
        messages: [],
        chat: [],
        topic: null,
        step: null,
        progress: null,
        failure: null,
        materials_seen_at: now(),
      }),
      tasks: () => ({
        ...own,
        created_at: now(),
        source: null,
        figures: [],
        answer: null,
        answered_at: null,
        verdict: null,
        mistake: null,
        feedback: null,
        solution: "",
        material_ids: [],
        earlier: [],
        helped: false,
        given_up_at: null,
      }),
    },
  });
}

export type TutoringDb = ReturnType<typeof createTutoringDb>;

export const fileOf = (db: TutoringDb, name: string) =>
  db.tables.course_files.find((row) => row.name === name)?.content as
    string | undefined;

const place = (document: string, number: number, from: number, to = from) => ({
  document,
  from: number,
  to: number,
  pageFrom: from,
  pageTo: to,
});

/** A map with the script's two topics, of which the old exam asks the first. */
export const courseMap: CourseMap = {
  documents: [
    { id: "D1", materialId: SCRIPT, name: "Script" },
    { id: "D2", materialId: EXAM, name: "Exam 2025" },
  ],
  parts: [
    {
      id: "P1",
      title: "Script",
      kind: "teaching",
      place: { document: "D1", from: 1, to: 2, pageFrom: 1, pageTo: 30 },
      aside: [],
      printed: "",
      plan: "",
      gone: false,
      copies: [],
      repeats: null,
      calls: { find_parts: ["c1"], cut_topics: ["c2"] },
    },
    {
      id: "P2",
      title: "Exam 2025",
      kind: "exam",
      place: place("D2", 1, 1),
      aside: [],
      printed: "",
      plan: "",
      gone: false,
      copies: [],
      repeats: null,
      calls: { list_tasks: ["c3"], place_questions: ["c4"] },
    },
  ],
  topics: [
    {
      id: "t1",
      part: "P1",
      title: "Mean",
      question: "What is typical?",
      terms: ["mean"],
      places: [place("D1", 1, 1, 2)],
      needs: [],
    },
    {
      id: "t2",
      part: "P1",
      title: "Variance",
      question: "How spread out is it?",
      terms: ["variance"],
      places: [place("D1", 2, 30)],
      needs: ["t1"],
    },
  ],
  questions: [
    {
      id: "q1",
      part: "P2",
      label: "Problem 1",
      asks: "A SECRET STORY",
      points: 10,
      place: place("D2", 1, 1),
      topic: "t1",
      announced: null,
      solutions: [],
    },
  ],
  announced: [],
  calls: { join_parts: [] },
};

/** Stores a prepared Course. */
export function seedPrepared(db: TutoringDb, map: CourseMap = courseMap) {
  const file = (name: string, content: string) => ({
    course_id: COURSE,
    owner: STUDENT,
    name,
    content,
  });
  db.tables.course_files.push(file(MAP_FILE, JSON.stringify(map)));
  db.tables.preparations.push({
    course_id: COURSE,
    owner: STUDENT,
    status: "ready",
    progress: null,
    failure: null,
    attempt: 1,
    heartbeat_at: new Date().toISOString(),
    material_ids: map.documents.map(({ materialId }) => materialId),
  });
}

type CannedAnswer =
  | string
  | { text?: string; tool: string; input: Record<string, unknown> }
  | Error;

const textOf = (content: unknown) =>
  Array.isArray(content)
    ? content.map((part: { text?: string }) => part.text ?? "").join("\n")
    : String(content);

const usage = {
  inputTokens: {
    total: 100,
    noCache: 100,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 20, text: 20, reasoning: undefined },
};

/**
 * A model that gives these answers in turn, or for calls made at once the one
 * for what it was sent, and keeps what it was sent.
 */
export function answersModel(
  answers:
    | Array<CannedAnswer | object>
    | ((sent: string) => CannedAnswer | object | undefined),
) {
  const prompts: string[] = [];
  const model = new MockLanguageModelV4({
    doStream: async ({ prompt }) => {
      prompts.push(JSON.stringify(prompt));
      const answer =
        typeof answers === "function"
          ? answers(textOf(prompt.at(-1)?.content))
          : answers[prompts.length - 1];
      if (answer === undefined) throw new Error("No answer left.");
      if (answer instanceof Error) throw answer;
      const isTool = typeof answer === "object" && "tool" in answer;
      const canned = answer as Exclude<CannedAnswer, string | Error>;
      const text = isTool
        ? (canned.text ?? "")
        : typeof answer === "string"
          ? answer
          : JSON.stringify(answer);
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start" as const, id: "1" },
            { type: "text-delta" as const, id: "1", delta: text },
            { type: "text-end" as const, id: "1" },
            ...(isTool
              ? [
                  {
                    type: "tool-call" as const,
                    toolCallId: `call-${prompts.length}`,
                    toolName: canned.tool,
                    input: JSON.stringify(canned.input),
                  },
                ]
              : []),
            {
              type: "finish" as const,
              finishReason: {
                unified: isTool ? ("tool-calls" as const) : ("stop" as const),
                raw: undefined,
              },
              usage,
            },
          ],
        }),
      };
    },
  });
  return { model, prompts };
}

/** The answers of each task in turn, and what each call was sent. */
export function useAnswers(
  byTask: Partial<Record<AiTask, Parameters<typeof answersModel>[0]>>,
) {
  const models = Object.entries(byTask).map(
    ([task, answers]) => [task, answersModel(answers)] as const,
  );
  useMockModels(
    Object.fromEntries(models.map(([task, { model }]) => [task, model])),
  );
  return Object.fromEntries(
    models.map(([task, { prompts }]) => [task, prompts]),
  ) as Record<AiTask, string[]>;
}

/** A session on the topic t1 that waits for the tutor. */
export const beginTopic = (db: TutoringDb, step: string) =>
  db.tables.sessions.push({
    id: SESSION,
    owner: STUDENT,
    course_id: COURSE,
    kind: "topic",
    topic: "t1",
    step,
    turn: 1,
    working: true,
    heartbeat_at: new Date().toISOString(),
  });

/** A task of the topic t1 with an answer that waits for its verdict. */
export const handIn = (db: TutoringDb, answer: string, over: FakeRow = {}) =>
  db.tables.tasks.push({
    id: "task-1",
    owner: STUDENT,
    course_id: COURSE,
    topic: "t1",
    kind: "try",
    text: "Compute the mean of 1 and 3.",
    solution: "THE SOLUTION is 2",
    material_ids: [] as string[],
    figures: [],
    answer,
    verdict: null,
    mistake: null,
    feedback: null,
    earlier: [],
    helped: false,
    given_up_at: null,
    created_at: new Date().toISOString(),
    ...over,
  });

/** Changes these fields of a stored JSON file. */
export function changeFile(db: TutoringDb, name: string, over: object) {
  const file = db.tables.course_files.find((each) => each.name === name)!;
  const before = JSON.parse(String(file.content)) as object;
  file.content = JSON.stringify({ ...before, ...over });
}

/** A confirmed plan that keeps these old exams for the end. */
export const seedPlan = (db: TutoringDb, keptParts: string[]) =>
  db.tables.course_files.push({
    course_id: COURSE,
    owner: STUDENT,
    name: "plan.json",
    content: JSON.stringify({
      examDate: null,
      hoursPerWeek: null,
      goal: "Pass",
      background: "Little",
      wishes: "",
      briefly: [],
      leftOut: [],
      known: [],
      keptParts,
      // After everything a test makes, whenever it runs.
      keptSince: keptParts.length > 0 ? "2100-01-01T00:00:00Z" : null,
      confirmed: true,
    }),
  });
