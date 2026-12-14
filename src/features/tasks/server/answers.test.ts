// @vitest-environment node
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { mockTextModel, useMockModels } from "@/lib/ai/testing";
import { silenceLogs } from "@/lib/log-testing";
import { fakeSupabase, type FakeRow } from "@/lib/supabase/testing";
import type { Supabase } from "@/lib/supabase/types";

/**
 * Answering a task on the Student's session client, with a mock `tutoring`
 * model for `feedback` and `help`: what is stored, and the verdicts.
 */

vi.mock("server-only", () => ({}));
const askChapter = vi.fn(async () => "answered");
vi.mock("@/features/chapters/server", () => ({ askChapter }));
vi.mock("@/lib/ai/pacing", () => ({ paceCall: async () => 0 }));

const STUDENT = "11111111-1111-1111-1111-111111111111";
const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";
const TASK = "eeeeeeee-0000-4000-8000-000000000001";
const DAY = "2026-12-13";

function createDb() {
  return fakeSupabase({
    userId: STUDENT,
    tables: {
      courses: [{ id: COURSE, owner: STUDENT, language: "English" }],
      materials: [] as FakeRow[],
      kcs: ["a", "b", "p"].map((id) => ({
        id,
        course_id: COURSE,
        name: `KC ${id}`,
        description: `About ${id}.`,
        retired_at: null,
      })),
      prerequisite_links: [{ course_id: COURSE, from_kc: "p", to_kc: "a" }],
      tasks: [
        {
          id: TASK,
          owner: STUDENT,
          course_id: COURSE,
          session_id: null,
          kind: "new",
          statement: "Find x with 2x = 6.",
          pictures: [],
          steps: [
            { kcId: "a", shows: "Divides by 2." },
            { kcId: "b", shows: "States x = 3." },
          ],
          solution: "x = 3.",
          final_answers: [{ label: "x", value: "3", anyOrder: false }],
        },
      ],
      task_kcs: ["a", "b"].map((kc_id) => ({ task_id: TASK, kc_id })),
      answers: [] as FakeRow[],
      results: [] as FakeRow[],
      chapter_kcs: [{ chapter_id: "chapter-1", course_id: COURSE, kc_id: "b" }],
      ai_usage: [] as FakeRow[],
    },
    foreignKeys: {
      answers: { task_id: "tasks" },
      task_kcs: { task_id: "tasks" },
      results: { answer_id: "answers", kc_id: "kcs" },
    },
    defaults: {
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
      results: () => ({ disputed: false }),
      ai_usage: () => ({ created_at: new Date().toISOString() }),
    },
  });
}

let db = createDb();
const client = () => db as unknown as Supabase;

const { correctAnswer, handInAnswer, judgeReadAgain, settleAnswer } =
  await import("./answers");
const { improveAfterMistakes } = await import("./mistakes");
const { askForHelp, showSolution } = await import("./help");

type Judged = [string, string] | [string, string, string[]];

/** The flaw kind that gives each judgement in code. */
const FLAWS: Record<string, string[]> = {
  right: [],
  slip: ["small"],
  wrong: ["wrong"],
  open: ["missing"],
};

/** The feedback a step list gives: [judgement, reason] per step, as flaws. */
const feedback = (
  steps: Array<[string, string]>,
  extra: Record<string, unknown> = {},
) => ({
  read: "",
  readable: true,
  steps: steps.map(([judgement, reason], i) => ({
    step: i + 1,
    flaws: FLAWS[judgement]!.map((kind) => ({ kind, what: reason })),
    reason,
  })),
  finalAnswers: [],
  prerequisites: [],
  ...extra,
});

/** Mocks each call with the answers given in order; the prompts seen. */
function useAnswers(answers: unknown[]) {
  const seen: string[] = [];
  let call = 0;
  useMockModels({
    tutoring: new MockLanguageModelV4({
      doStream: async (options) => {
        seen.push(JSON.stringify(options.prompt));
        return mockTextModel(JSON.stringify(answers[call++])).doStream(options);
      },
    }),
  });
  return seen;
}

const verdicts = () =>
  db.tables.results.map((r) => [r.kc_id, r.verdict, r.day] as Judged);

beforeEach(() => {
  db = createDb();
  askChapter.mockClear();
  silenceLogs("warn");
});

describe("answering a task", () => {
  test("a mistake waits for the correction; right only after it is With help", async () => {
    useAnswers([
      feedback([
        ["right", "Good."],
        ["wrong", "x is not 4."],
      ]),
      feedback(
        [
          ["right", "Good."],
          ["right", "Yes."],
        ],
        { prerequisites: [1] },
      ),
    ]);
    const request = { text: "x = 4", photos: [], day: DAY };

    expect(await handInAnswer(client(), TASK, request)).toEqual({
      kind: "judged",
      settled: false,
    });
    expect(db.tables.results).toEqual([]);
    expect(await handInAnswer(client(), TASK, request)).toEqual({
      kind: "closed",
    });

    await correctAnswer(client(), TASK, { ...request, text: "x = 3" });
    expect(db.tables.answers).toMatchObject([
      { text: "x = 4", correction: "x = 3" },
    ]);
    expect(verdicts()).toEqual([
      ["a", "right", DAY],
      ["b", "with_help", DAY],
      ["p", "right", DAY],
    ]);
  });

  test("a right final answer makes a wrong step a slip and settles at once", async () => {
    useAnswers([
      feedback(
        [
          ["right", "Good."],
          ["wrong", "Wrote 3 as 8."],
        ],
        { finalAnswers: [{ label: "x", value: "3" }] },
      ),
    ]);
    expect(
      await handInAnswer(client(), TASK, {
        text: "x = 3",
        photos: [],
        day: DAY,
      }),
    ).toEqual({ kind: "judged", settled: true });
    expect(db.tables.results).toMatchObject([
      { kc_id: "a", verdict: "right" },
      { kc_id: "b", verdict: "slip", mistake: "Wrote 3 as 8." },
    ]);
  });

  test("the judgement follows the flaws, and an unsure task counts nothing", async () => {
    db.tables.tasks[0]!.unsure = "The two solutions differ.";
    useAnswers([
      feedback([
        ["right", "Good."],
        ["slip", "A typo."],
      ]),
    ]);
    await handInAnswer(client(), TASK, { text: "x = 3", photos: [], day: DAY });
    expect(db.tables.answers[0]!.judgement).toMatchObject([
      { step: 0, judgement: "right", flaws: [] },
      { step: 1, judgement: "slip", flaws: [{ kind: "small" }] },
    ]);
    expect(db.tables.results.map((r) => r.verdict)).toEqual(["open", "open"]);
  });

  test("two hand-ins at once store one verdict per KC", async () => {
    const right = feedback([
      ["right", "Good."],
      ["right", "Good."],
    ]);
    useAnswers([right, right]);
    // The unique index makes both requests share one answer.
    db.tables.answers.push({
      id: "ans-1",
      course_id: COURSE,
      task_id: TASK,
      owner: STUDENT,
      text: null,
      photos: [],
      read: null,
      help: [],
      judgement: null,
      correction: null,
      corrected_judgement: null,
      created_at: "2026-12-13T08:00:00Z",
    });
    const request = { text: "x = 3", photos: [], day: DAY };
    const outcomes = await Promise.all([
      handInAnswer(client(), TASK, request),
      handInAnswer(client(), TASK, request),
    ]);
    expect(outcomes.map((o) => o.kind).sort()).toEqual(["closed", "judged"]);
    expect(db.tables.results).toHaveLength(2);
  });

  test("a Mock exam task takes no hand-in through the session", async () => {
    db.tables.tasks[0]!.exam_run_id = "run-1";
    expect(
      await handInAnswer(client(), TASK, { text: "x", photos: [], day: DAY }),
    ).toEqual({ kind: "closed" });
    expect(await showSolution(client(), TASK, DAY)).toBeNull();
  });

  test("an unreadable photo gives no judgement", async () => {
    const path = `${STUDENT}/${COURSE}/photo-1.jpg`;
    db.files.seed("course-files", path, {
      body: "jpeg",
      contentType: "image/jpeg",
    });
    const seen = useAnswers([feedback([], { readable: false })]);

    expect(
      await handInAnswer(client(), TASK, {
        text: null,
        photos: [path],
        day: DAY,
      }),
    ).toEqual({ kind: "unreadable" });
    expect(seen[0]).toContain("image/jpeg");
    expect(db.tables.answers).toMatchObject([{ judgement: null }]);
  });

  test("a hint's step and the shown solution count as With help", async () => {
    useAnswers([{ reply: "Divide both sides.", steps: [1] }]);
    expect(
      await askForHelp(client(), TASK, { question: null, answer: "2x = 6" }),
    ).toEqual({ kind: "replied", reply: "Divide both sides." });

    expect(await showSolution(client(), TASK, DAY)).toEqual({
      solution: "x = 3.",
    });
    expect(db.tables.answers).toMatchObject([
      {
        help: [
          { kind: "hint", steps: [0] },
          { kind: "solution", steps: [0, 1] },
        ],
      },
    ]);
    expect(verdicts()).toEqual([
      ["a", "with_help", DAY],
      ["b", "with_help", DAY],
    ]);
  });
});

describe("after the feedback", () => {
  test("left without the correction, a mistake stays wrong and improves its passage", async () => {
    useAnswers([
      feedback([
        ["right", "Good."],
        ["wrong", "x is not 4."],
      ]),
    ]);
    await handInAnswer(client(), TASK, { text: "x = 4", photos: [], day: DAY });
    await settleAnswer(client(), TASK, DAY);
    await improveAfterMistakes(client(), TASK);

    expect(verdicts()).toEqual([
      ["a", "right", DAY],
      ["b", "wrong", DAY],
    ]);
    expect(askChapter).toHaveBeenCalledExactlyOnceWith(client(), "chapter-1", {
      question: expect.stringContaining(
        '"KC b" I made this mistake: x is not 4.',
      ),
      passage: null,
    });
  });

  test("a corrected reading is judged again, and the old verdicts no longer count", async () => {
    useAnswers([
      feedback([
        ["right", "Good."],
        ["right", "Yes."],
      ]),
      feedback([
        ["right", "Good."],
        ["slip", "A typo."],
      ]),
    ]);
    await handInAnswer(client(), TASK, { text: "x = 3", photos: [], day: DAY });
    await judgeReadAgain(client(), TASK, { read: "x = 3.", day: DAY });

    expect(
      db.tables.results.map((r) => [r.kc_id, r.verdict, r.disputed]),
    ).toEqual([
      ["a", "right", true],
      ["b", "right", true],
      ["a", "right", false],
      ["b", "slip", false],
    ]);
  });
});
