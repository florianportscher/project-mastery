// @vitest-environment node
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { mockTextModel, useMockModels } from "@/lib/ai/testing";
import { silenceLogs } from "@/lib/log-testing";
import { fakeSupabase, type FakeRow } from "@/lib/supabase/testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

/**
 * A Mock exam in-process: prepared, sat, handed in and graded on the
 * fake tables, with a mock `tutoring` model. `start` runs a workflow at
 * once; the clock's sleep waits until the test lets it go.
 */

vi.mock("server-only", () => ({}));

const running: Array<Promise<unknown>> = [];
vi.mock("workflow/api", () => ({
  start: async (
    fn: (...args: unknown[]) => Promise<unknown>,
    args: unknown[],
  ) => {
    running.push(fn(...args));
    return {};
  },
}));
let wakeClock = () => {};
vi.mock("workflow", async (original) => ({
  ...(await original<typeof import("workflow")>()),
  sleep: () =>
    new Promise<void>((resolve) => {
      wakeClock = resolve;
    }),
}));

const STUDENT = "11111111-1111-1111-1111-111111111111";
const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";
const MATERIAL = "aaaaaaaa-0000-4000-8000-000000000001";
const EXAM = "eeeeeeee-0000-4000-8000-000000000001";
const KC = "cccccccc-0000-4000-8000-000000000001";

const chunk = (id: string, page: number): FakeRow => ({
  id,
  course_id: COURSE,
  material_id: MATERIAL,
  position: page,
  page_from: page,
  page_to: page,
  markdown: `Text of ${id}.`,
  heading: null,
});

/** A Reserved exam with the Exercises e1 and e2, both with printed solutions. */
function createDb() {
  const ids = ["e1", "e2"];
  return fakeSupabase({
    userId: STUDENT,
    tables: {
      courses: [{ id: COURSE, owner: STUDENT, name: "Stats", language: null }],
      materials: [
        {
          id: MATERIAL,
          course_id: COURSE,
          name: "Exam",
          position: 0,
          parse_status: "parsed",
          language: "English",
        },
      ],
      material_pages: [] as FakeRow[],
      chunks: ids.flatMap((id, i) => [
        chunk(`q-${id}`, i),
        chunk(`s-${id}`, i),
      ]),
      kcs: [
        {
          id: KC,
          course_id: COURSE,
          name: "p-value",
          description: "What a p-value says.",
          origin: "content",
          position: 0,
          retired_at: null,
        },
      ],
      kc_sources: [] as FakeRow[],
      prerequisite_links: [] as FakeRow[],
      exams: [
        {
          id: EXAM,
          owner: STUDENT,
          course_id: COURSE,
          name: "Exam 2024",
          position: 0,
          confirmed: true,
          reserved: true,
        },
      ],
      exercises: ids.map((id, i) => ({
        id,
        course_id: COURSE,
        question_chunk_id: `q-${id}`,
        difficulty: 1,
        final_answers: null,
        exam_id: EXAM,
        position: i,
      })),
      exercise_kcs: ids.map((id) => ({
        exercise_id: id,
        kc_id: KC,
        course_id: COURSE,
      })),
      exercise_chunks: ids.flatMap((id) =>
        (["question", "solution"] as const).map((role) => ({
          exercise_id: id,
          chunk_id: `${role === "question" ? "q" : "s"}-${id}`,
          role,
          position: 0,
          course_id: COURSE,
        })),
      ),
      exam_runs: [] as FakeRow[],
      tasks: [] as FakeRow[],
      task_kcs: [] as FakeRow[],
      answers: [] as FakeRow[],
      results: [] as FakeRow[],
      ai_usage: [] as FakeRow[],
    },
    foreignKeys: {
      exam_runs: { exam_id: "exams" },
      tasks: { exam_run_id: "exam_runs", exercise_id: "exercises" },
      answers: { task_id: "tasks" },
      results: { answer_id: "answers" },
      task_kcs: { task_id: "tasks" },
    },
    defaults: {
      ai_usage: () => ({ created_at: new Date().toISOString() }),
      exam_runs: () => ({
        owner: STUDENT,
        prepared_at: null,
        preparation_failed: false,
        started_at: null,
        started_on: null,
        handed_in_at: null,
        graded_at: null,
      }),
      tasks: () => ({ created_at: new Date().toISOString(), unsure: null }),
      answers: () => ({
        owner: STUDENT,
        created_at: new Date().toISOString(),
        text: null,
        photos: null,
        read: null,
        help: null,
        judgement: null,
        correction: null,
        corrected_judgement: null,
      }),
    },
  });
}

let db = createDb();
const client = () => markAdminClient(db as unknown as Supabase);
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => client() }));

const exam = await import("@/features/tasks/server");
const { loadExamRun } = exam;

const step = { kc: 1, part: null, shows: "The p-value is below 0.05." };

/** Mocks `tasks` and `feedback`; `judgeFails` makes the feedback calls fail. */
function useModels(judgeFails = false) {
  const calls: string[] = [];
  const model = new MockLanguageModelV4({
    doStream: async (options) => {
      const system = String(
        options.prompt.find((m) => m.role === "system")?.content ?? "",
      );
      const call = system.startsWith("You prepare tasks")
        ? "tasks"
        : system.startsWith("You judge")
          ? "feedback"
          : "solve";
      calls.push(call);
      if (call === "feedback" && judgeFails) throw new Error("down");
      const answer =
        call === "tasks"
          ? {
              tasks: [1, 2].map((job) => ({
                job,
                short: false,
                statement: "",
                pictures: [],
                steps: [step],
                solution: "",
                program: null,
                finalAnswers: [],
                untestable: null,
              })),
            }
          : {
              read: "",
              readable: true,
              steps: [
                {
                  step: 1,
                  flaws: [{ kind: "wrong", what: "Mixed up." }],
                  reason: "Mixed up.",
                },
              ],
              finalAnswers: [],
              prerequisites: [],
            };
      return mockTextModel(JSON.stringify(answer)).doStream(options);
    },
  });
  useMockModels({ tutoring: model });
  return calls;
}

const settle = async () => {
  while (running.length > 0) await running.shift();
};

/** A prepared and started run of the exam; the clock sleeps. */
async function startedRun() {
  const prepared = await exam.prepareMockExam(client(), {
    courseId: COURSE,
    examId: EXAM,
    minutes: 10,
  });
  await settle();
  const runId = prepared!.runId;
  expect(await exam.startMockExam(client(), runId, "2026-12-14")).toBe(true);
  const run = (await loadExamRun(client(), runId))!;
  return { runId, tasks: run.tasks, clock: running.shift()! };
}

const answer = (runId: string, taskId: string) =>
  exam.saveExamAnswer(client(), {
    runId,
    taskId,
    text: "p is small",
    photos: [],
  });

beforeEach(() => {
  db = createDb();
  running.length = 0;
  silenceLogs("warn", "error");
});

describe("preparing", () => {
  test("one task per Exercise in printed order; the unseen exam reaches only its own preparation", async () => {
    const calls = useModels();
    const { runId, tasks } = await startedRun();

    expect(calls).toEqual(["tasks"]);
    expect(tasks.map((t) => t.statement)).toEqual([
      "Text of q-e1.",
      "Text of q-e2.",
    ]);
    expect(db.tables.exam_runs).toMatchObject([
      { id: runId, minutes: 10, started_on: "2026-12-14" },
    ]);
    expect(db.tables.exam_runs[0]!.prepared_at).not.toBeNull();
  });

  test("an Exercise whose program fails twice ends with steps from a last round, and the AI is unsure", async () => {
    let tasksCalls = 0;
    const prompts: string[] = [];
    useMockModels({
      tutoring: new MockLanguageModelV4({
        doStream: async (options) => {
          tasksCalls += 1;
          prompts.push(JSON.stringify(options.prompt));
          const broken = tasksCalls < 3;
          const answer = {
            tasks: [1, 2].map((job) => ({
              job,
              short: false,
              statement: "",
              pictures: [],
              steps: [
                { ...step, part: "a)" },
                { ...step, part: "b)" },
              ],
              solution: broken ? "p = {{p}}." : "p is small.",
              program: broken ? "p = 1 +" : null,
              finalAnswers: [],
              untestable: null,
            })),
          };
          return mockTextModel(JSON.stringify(answer)).doStream(options);
        },
      }),
    });
    const { tasks } = await startedRun();

    expect(tasksCalls).toBe(3);
    expect(prompts[2]).toContain("### Last round");
    expect(tasks.map((t) => t.statement)).toEqual([
      "Text of q-e1.",
      "Text of q-e2.",
    ]);
    expect(db.tables.tasks).toMatchObject([
      {
        steps: [{ part: "a)" }, { part: "b)" }],
        solution: "Text of s-e1.",
      },
      {
        steps: [{ part: "a)" }, { part: "b)" }],
        solution: "Text of s-e2.",
      },
    ]);
    expect(db.tables.tasks[0]!.unsure).toContain("The program failed");
  });

  test("a later run uses the tasks prepared before, without a call", async () => {
    const calls = useModels();
    const first = await exam.prepareMockExam(client(), {
      courseId: COURSE,
      examId: EXAM,
      minutes: 10,
    });
    await settle();
    // Not started, so it is dropped for the next.
    await exam.prepareMockExam(client(), {
      courseId: COURSE,
      examId: EXAM,
      minutes: 90,
    });
    await settle();

    expect(calls).toEqual(["tasks"]);
    expect(db.tables.exam_runs.map((r) => r.minutes)).toEqual([90]);
    const runId = db.tables.exam_runs[0]!.id;
    expect(first?.runId).not.toBe(runId);
    expect(db.tables.tasks.filter((t) => t.exam_run_id === runId)).toHaveLength(
      2,
    );
  });
});

describe("handing in and feedback", () => {
  test("by the Student and by the clock at once, it counts once", async () => {
    const calls = useModels();
    const { runId, tasks, clock } = await startedRun();
    expect(await answer(runId, tasks[0]!.id)).toBe(true);

    wakeClock();
    await Promise.all([exam.handInMockExam(client(), runId), clock]);
    await settle();

    expect(calls).toEqual(["tasks", "feedback"]);
    expect(db.tables.results).toMatchObject([
      { owner: STUDENT, kc_id: KC, verdict: "wrong", day: "2026-12-14" },
    ]);
    const run = (await loadExamRun(client(), runId))!;
    expect(run.tasks.map((t) => t.result)).toEqual(["wrong", "open"]);
    expect(await answer(runId, tasks[1]!.id)).toBe(false);
    expect(await exam.handInMockExam(client(), runId)).toBe(false);
    expect(calls).toHaveLength(2);
  });

  test("a failed feedback leaves the others alone and can be tried again", async () => {
    useModels(true);
    const { runId, tasks } = await startedRun();
    await answer(runId, tasks[0]!.id);
    await answer(runId, tasks[1]!.id);
    await exam.handInMockExam(client(), runId);
    await settle();

    let run = (await loadExamRun(client(), runId))!;
    expect(run.gradedAt).not.toBeNull();
    expect(run.tasks.map((t) => t.failed)).toEqual([true, true]);

    useModels();
    expect(await exam.retryExamFeedback(client(), tasks[0]!.id)).toBe("judged");
    run = (await loadExamRun(client(), runId))!;
    expect(run.tasks.map((t) => [t.result, t.failed])).toEqual([
      ["wrong", false],
      ["open", true],
    ]);
  });

  test("an empty exam is graded without a call", async () => {
    const calls = useModels();
    const { runId } = await startedRun();
    await exam.handInMockExam(client(), runId);
    await settle();

    expect(calls).toEqual(["tasks"]);
    expect(db.tables.results).toEqual([]);
    expect((await loadExamRun(client(), runId))!.gradedAt).not.toBeNull();
  });
});

describe("the list of old exams", () => {
  test("a Reserved exam is unseen until its run is handed in, then seen", async () => {
    useModels();
    const list = () => exam.listMockExams(client(), COURSE);
    expect((await list()).exams).toMatchObject([
      { id: EXAM, unseen: true, seen: false, exercises: 2, solved: 0 },
    ]);

    const { runId, tasks } = await startedRun();
    expect((await list()).open).toMatchObject({ id: runId, started: true });
    await answer(runId, tasks[0]!.id);
    await exam.handInMockExam(client(), runId);
    await settle();

    const after = await list();
    expect(after.exams).toMatchObject([
      { unseen: false, seen: true, solved: 1 },
    ]);
    expect(after.open).toBeNull();
  });
});
