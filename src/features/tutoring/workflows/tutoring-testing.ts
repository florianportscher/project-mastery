import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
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
      }),
    },
  });
}

export type TutoringDb = ReturnType<typeof createTutoringDb>;

export const fileOf = (db: TutoringDb, name: string) =>
  db.tables.course_files.find((row) => row.name === name)?.content as
    string | undefined;

export const outlineFile = {
  documents: [
    { id: "D1", materialId: SCRIPT, name: "Script" },
    { id: "D2", materialId: EXAM, name: "Exam 2025" },
  ],
  entries: [
    {
      id: "S1",
      type: "section",
      document: "D1",
      title: "Mean",
      pageFrom: 1,
      pageTo: 2,
      kind: "lecture",
      about: "- Mean",
      uses: "",
      assumes: "",
      points: null,
      parts: [],
    },
    {
      id: "T1",
      type: "task",
      document: "D2",
      title: "Problem 1",
      pageFrom: 1,
      pageTo: 1,
      kind: "exam",
      about: "A SECRET STORY",
      uses: "",
      assumes: "",
      points: 10,
      parts: [],
    },
  ],
  facts: [],
};

export const mapFile = `# Course
About statistics.

## t1 Mean
question: What is typical?
ability: Computes the mean
builds on: -
confused with: -
sections: S1
tasks: T1
weight: high

## t2 Variance
question: How spread out is it?
ability: Computes the variance
builds on: t1
confused with: -
sections: S2
tasks: -
weight: low`;

/** Stores a prepared Course. */
export function seedPrepared(db: TutoringDb) {
  const file = (name: string, content: string) => ({
    course_id: COURSE,
    owner: STUDENT,
    name,
    content,
  });
  db.tables.course_files.push(
    file("outline.json", JSON.stringify(outlineFile)),
    file("toc.md", mapFile),
  );
  db.tables.preparations.push({
    course_id: COURSE,
    owner: STUDENT,
    status: "ready",
    progress: null,
    failure: null,
    attempt: 1,
    heartbeat_at: new Date().toISOString(),
  });
}

type CannedAnswer =
  | string
  | { text?: string; tool: string; input: Record<string, unknown> }
  | Error;

const usage = {
  inputTokens: {
    total: 100,
    noCache: 100,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 20, text: 20, reasoning: undefined },
};

/** A model that gives these answers in turn and keeps what it was sent. */
export function answersModel(answers: Array<CannedAnswer | object>) {
  const prompts: string[] = [];
  const model = new MockLanguageModelV4({
    doStream: async ({ prompt }) => {
      prompts.push(JSON.stringify(prompt));
      const answer = answers[prompts.length - 1];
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
export const handIn = (db: TutoringDb, answer: string) =>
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
    created_at: new Date().toISOString(),
  });

/** A confirmed plan that keeps these Materials for the end. */
export const seedPlan = (db: TutoringDb, lockedMaterialIds: string[]) =>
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
      lockedMaterialIds,
      confirmed: true,
    }),
  });
