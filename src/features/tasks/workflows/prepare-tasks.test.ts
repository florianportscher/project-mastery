// @vitest-environment node
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { mockTextModel, useMockModels } from "@/lib/ai/testing";
import { silenceLogs } from "@/lib/log-testing";
import { fakeSupabase, type FakeRow } from "@/lib/supabase/testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

/**
 * Preparing tasks in-process on the admin client's tables, with a mock
 * `tutoring` model for `tasks` and `solve` and the real math runner.
 */

vi.mock("server-only", () => ({}));

const STUDENT = "11111111-1111-1111-1111-111111111111";
const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";
const MATERIAL = "aaaaaaaa-0000-4000-8000-000000000001";
const SESSION = "dddddddd-0000-4000-8000-000000000001";
const KC = "cccccccc-0000-4000-8000-000000000001";

const chunk = (id: string, page: number, markdown: string): FakeRow => ({
  id,
  course_id: COURSE,
  material_id: MATERIAL,
  position: page,
  page_from: page,
  page_to: page,
  markdown,
  heading: null,
  label: "content",
});

const exercise = (id: string, position: number): FakeRow => ({
  id,
  course_id: COURSE,
  question_chunk_id: `q-${id}`,
  difficulty: 1,
  final_answers: [{ label: "p", value: "0.02", anyOrder: false }],
  exam_id: null,
  position,
});

/** One KC, taught by a chapter, and the Exercises given, each on its own page. */
function createDb(exercises: Array<{ id: string; solution: boolean }>) {
  return fakeSupabase({
    userId: STUDENT,
    tables: {
      courses: [
        { id: COURSE, owner: STUDENT, name: "Statistics", language: null },
      ],
      materials: [
        {
          id: MATERIAL,
          owner: STUDENT,
          course_id: COURSE,
          name: "Script",
          position: 0,
          parse_status: "parsed",
          language: "English",
        },
      ],
      material_pages: [
        {
          material_id: MATERIAL,
          page_number: 12,
          units: [
            { markdown: "p-value: probability under H0.", label: "content" },
          ],
          pictures: [],
        },
        ...exercises.map((_, i) => ({
          material_id: MATERIAL,
          page_number: 20 + i,
          units: [],
          pictures: [
            {
              description: "A table of tosses",
              box: { left: 1, top: 1, right: 9, bottom: 9 },
            },
          ],
        })),
      ],
      chunks: [
        chunk("chunk-1", 12, "p-value: probability under H0."),
        ...exercises.flatMap((e, i) => [
          chunk(`q-${e.id}`, 20 + i, `Exercise ${e.id}: test a coin.`),
          chunk(`s-${e.id}`, 20 + i, `Solution ${e.id}: p = 0.02.`),
        ]),
      ],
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
      kc_sources: [{ kc_id: KC, chunk_id: "chunk-1", course_id: COURSE }],
      prerequisite_links: [] as FakeRow[],
      exercises: exercises.map((e, i) => exercise(e.id, i)),
      exercise_kcs: exercises.map((e) => ({
        exercise_id: e.id,
        kc_id: KC,
        course_id: COURSE,
      })),
      exercise_chunks: exercises.flatMap((e) => [
        {
          exercise_id: e.id,
          chunk_id: `q-${e.id}`,
          role: "question",
          position: 0,
          course_id: COURSE,
        },
        ...(e.solution
          ? [
              {
                exercise_id: e.id,
                chunk_id: `s-${e.id}`,
                role: "solution",
                position: 0,
                course_id: COURSE,
              },
            ]
          : []),
      ]),
      chapter_kcs: [
        { chapter_id: "chapter-1", course_id: COURSE, kc_id: KC, position: 0 },
      ],
      sessions: [
        {
          id: SESSION,
          owner: STUDENT,
          course_id: COURSE,
          started_on: "2026-12-13",
        },
      ],
      tasks: [] as FakeRow[],
      task_kcs: [] as FakeRow[],
      answers: [] as FakeRow[],
      results: [] as FakeRow[],
      ai_usage: [] as FakeRow[],
    },
    foreignKeys: {
      answers: { task_id: "tasks" },
      results: { answer_id: "answers" },
      task_kcs: { task_id: "tasks" },
    },
    defaults: { ai_usage: () => ({ created_at: new Date().toISOString() }) },
  });
}

let db = createDb([]);
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));

const { prepareTasks } = await import("./prepare-tasks");

type TaskAnswer = Record<string, unknown>;

const task = (fields: TaskAnswer = {}): TaskAnswer => ({
  job: 1,
  short: false,
  statement: "",
  pictures: [],
  steps: [{ kc: 1, part: null, shows: "The p-value is below 0.05." }],
  solution: "",
  program: null,
  finalAnswers: [],
  untestable: null,
  ...fields,
});

/** A new task whose program computes p; the solve call answers `solved`. */
const newTask = task({
  statement: "A coin shows heads {{heads}} times in 10 tosses. Find p.",
  solution: "p = {{p}}.",
  program: "heads = 9\np = 11 / 1024",
  finalAnswers: [{ label: "p", value: "p", unit: null, anyOrder: false }],
});

/**
 * Mocks `tasks` and `solve` with the answers given, one per call, the last
 * one repeating; the calls made, in order, with their prompts.
 */
function useTaskModels(
  tasks: TaskAnswer[][],
  solved: string[] = [],
  missing: string[][] = [],
) {
  const seen: Array<{ call: string; prompt: string }> = [];
  let tasksCalls = 0;
  let solveCalls = 0;
  const model = new MockLanguageModelV4({
    doStream: async (options) => {
      const system = String(
        options.prompt.find((m) => m.role === "system")?.content ?? "",
      );
      const call = system.startsWith("You prepare tasks") ? "tasks" : "solve";
      seen.push({ call, prompt: JSON.stringify(options.prompt) });
      const answer =
        call === "tasks"
          ? { tasks: tasks[Math.min(tasksCalls++, tasks.length - 1)] }
          : {
              working: "Worked out.",
              program: null,
              missing: missing[solveCalls] ?? [],
              finalAnswers: [
                {
                  label: "p",
                  value: solved[Math.min(solveCalls++, solved.length - 1)],
                  unit: null,
                },
              ],
            };
      return mockTextModel(JSON.stringify(answer)).doStream(options);
    },
  });
  useMockModels({ tutoring: model });
  return seen;
}

const prepare = () => prepareTasks({ sessionId: SESSION, groups: [[KC]] });
const calls = (seen: Array<{ call: string }>) => seen.map((s) => s.call);

beforeEach(() => {
  db = createDb([]);
  silenceLogs("warn");
});

describe("prepareTasks", () => {
  test("a real Exercise with a printed solution is stored with its pictures and keys, without solve; again, no call", async () => {
    db = createDb([{ id: "exercise-1", solution: true }]);
    const seen = useTaskModels([[task({ pictures: [1] })]]);
    await prepare();

    expect(calls(seen)).toEqual(["tasks"]);
    expect(seen[0]!.prompt).toContain("Exercise exercise-1: test a coin.");
    expect(db.tables.tasks).toMatchObject([
      {
        session_id: SESSION,
        kind: "exercise",
        exercise_id: "exercise-1",
        statement: "Exercise exercise-1: test a coin.",
        pictures: [`${MATERIAL}#20/1`],
        steps: [{ kcId: KC, part: null, shows: "The p-value is below 0.05." }],
        solution: "Solution exercise-1: p = 0.02.",
        final_answers: [{ label: "p", value: "0.02", anyOrder: false }],
      },
    ]);
    expect(db.tables.task_kcs).toMatchObject([{ kc_id: KC }]);

    await prepare();
    expect(calls(seen)).toEqual(["tasks"]);
  });

  test("a new task's numbers come from its program, and an equal solution stores it", async () => {
    const seen = useTaskModels([[newTask]], ["11/1024"]);
    await prepare();

    expect(calls(seen)).toEqual(["tasks", "solve"]);
    expect(seen[1]!.prompt).toContain("A coin shows heads 9 times");
    expect(seen[1]!.prompt).not.toContain("p = 0.01074");
    expect(db.tables.tasks).toMatchObject([
      {
        kind: "new",
        exercise_id: null,
        statement: "A coin shows heads 9 times in 10 tosses. Find p.",
        solution: "p = 0.01074.",
      },
    ]);
  });

  test("a new task whose solutions differ twice ends in a task without numbers", async () => {
    const plain = task({
      statement: "Explain what a p-value says about a coin.",
      solution: "It is a probability under H0.",
    });
    const seen = useTaskModels([[newTask], [newTask], [plain]], ["0.5"]);
    expect(await prepare()).toBe(true);

    expect(calls(seen)).toEqual(["tasks", "solve", "tasks", "solve", "tasks"]);
    expect(seen[2]!.prompt).toContain(
      "An independent solution reached other final answers",
    );
    expect(seen[4]!.prompt).toContain("### Last round");
    expect(db.tables.tasks).toMatchObject([
      { kind: "new", statement: "Explain what a p-value says about a coin." },
    ]);
  });

  test("a failed program is retried with its text, and two failures end in a task without numbers", async () => {
    const broken = { ...newTask, program: "heads = 9 +" };
    const plain = task({ statement: "Explain a p-value.", solution: "Done." });
    const seen = useTaskModels([[broken], [broken], [plain]]);
    expect(await prepare()).toBe(true);

    expect(calls(seen)).toEqual(["tasks", "tasks", "tasks"]);
    expect(seen[1]!.prompt).toContain("Your program was");
    expect(seen[1]!.prompt).toContain("heads = 9 +");
    expect(db.tables.tasks).toMatchObject([
      { statement: "Explain a p-value." },
    ]);
  });

  test("a last round that still writes placeholders ends in a task with their names", async () => {
    const broken = { ...newTask, program: "heads = 9 +" };
    useTaskModels([[broken]]);
    expect(await prepare()).toBe(true);
    expect(db.tables.tasks).toMatchObject([
      { statement: "A coin shows heads heads times in 10 tosses. Find p." },
    ]);
  });

  test("an Exercise whose solutions differ twice waits, and its KCs get a task without numbers", async () => {
    db = createDb([
      { id: "exercise-1", solution: false },
      { id: "exercise-2", solution: true },
    ]);
    const unprinted = task({
      solution: "p = {{p}}.",
      program: "p = 0.3",
      finalAnswers: [{ label: "p", value: "p", unit: null, anyOrder: false }],
    });
    const plain = task({
      statement: "Explain the p-value of a coin test.",
      solution: "Done.",
    });
    const seen = useTaskModels([[unprinted], [unprinted], [plain]], ["0.02"]);
    await prepare();

    expect(calls(seen)).toEqual(["tasks", "solve", "tasks", "solve", "tasks"]);
    expect(seen[4]!.prompt).toContain("### Last round");
    expect(db.tables.tasks).toMatchObject([
      { kind: "new", statement: "Explain the p-value of a coin test." },
    ]);
  });

  test("KCs that can't be tested in writing get the verdict untestable", async () => {
    useTaskModels([[task({ untestable: "It needs a lab.", steps: [] })]]);
    await prepare();

    expect(db.tables.tasks).toMatchObject([{ statement: "It needs a lab." }]);
    expect(db.tables.results).toMatchObject([
      { kc_id: KC, verdict: "untestable", day: "2026-12-13" },
    ]);
  });
});

describe("what a task says", () => {
  test("every part has its own step with the task's label", async () => {
    const parts = task({
      statement: "Explain a) the p-value and b) the test.",
      solution: "a) A probability. b) A decision rule.",
      steps: [
        { kc: 1, part: "a)", shows: "The p-value is a probability under H0." },
        { kc: 1, part: "b)", shows: "The test compares it with 0.05." },
      ],
    });
    useTaskModels([[parts]]);
    await prepare();

    expect(db.tables.tasks).toMatchObject([
      {
        steps: [
          { kcId: KC, part: "a)" },
          { kcId: KC, part: "b)" },
        ],
      },
    ]);
  });

  test("a new task without numbers is solved too, and a missing sketch is a disagreement", async () => {
    const plain = task({
      statement: "Look at the sketch and explain the p-value.",
      solution: "A probability.",
    });
    const fixed = task({
      statement: "Explain the p-value of a coin test.",
      solution: "A probability.",
    });
    const seen = useTaskModels([[plain], [fixed]], ["0"], [["the sketch"]]);
    await prepare();

    expect(calls(seen)).toEqual(["tasks", "solve", "tasks", "solve"]);
    expect(seen[2]!.prompt).toContain("the statement lacks: the sketch");
    expect(db.tables.tasks).toMatchObject([
      { statement: "Explain the p-value of a coin test." },
    ]);
  });

  test("a word that lost its umlaut is retried with the word named", async () => {
    db.tables.material_pages[0]!.units = [
      { markdown: "Der Körper ruht.", label: "content" },
    ];
    const damaged = task({ statement: "Erkläre den Krper.", solution: "Ok." });
    const fixed = task({ statement: "Erkläre den Körper.", solution: "Ok." });
    const seen = useTaskModels([[damaged], [fixed]], ["0"]);
    await prepare();

    expect(seen[1]!.prompt).toContain("Krper");
    expect(db.tables.tasks).toMatchObject([
      { statement: "Erkläre den Körper." },
    ]);
  });

  test("numbers use the Course language's decimal comma and typeset units", async () => {
    db.tables.materials[0]!.language = "German";
    const metres = task({
      statement: "Ein Stab ist {{len}} lang.",
      solution: "Länge: {{len}}.",
      program: "len = 2.5 m",
      finalAnswers: [{ label: "L", value: "len", unit: "m", anyOrder: false }],
    });
    useTaskModels([[metres]], ["2.5 m"]);
    await prepare();

    expect(db.tables.tasks).toMatchObject([
      { statement: "Ein Stab ist 2,5 m lang.", solution: "Länge: 2,5 m." },
    ]);
  });

  test("a KC that needed help gets one short question on that spot", async () => {
    db.tables.tasks.push({ id: "old", session_id: "old-session", steps: [] });
    db.tables.answers.push({ id: "old-answer", task_id: "old" });
    db.tables.results.push({
      answer_id: "old-answer",
      course_id: COURSE,
      kc_id: KC,
      verdict: "with_help",
      disputed: false,
      mistake: "Took p for the chance that H0 is true.",
      created_at: "2026-12-12T10:00:00Z",
    });
    const seen = useTaskModels([[newTask]], ["11/1024"]);
    await prepareTasks({
      sessionId: SESSION,
      groups: [[KC]],
      earlier: true,
      short: [KC],
    });

    expect(seen[0]!.prompt).toContain("one short question");
    expect(seen[0]!.prompt).toContain("Took p for the chance that H0 is true.");
    expect(db.tables.tasks.at(-1)).toMatchObject({
      kind: "short",
      earlier: true,
    });
  });
});
