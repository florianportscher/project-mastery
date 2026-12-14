// @vitest-environment node
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { mockTextModel, useMockModels } from "@/lib/ai/testing";
import { silenceLogs } from "@/lib/log-testing";
import { fakeSupabase, type FakeRow } from "@/lib/supabase/testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

/**
 * Preparing a session in-process on the admin client's tables, with a mock
 * `tutoring` model, and starting it as the Student does.
 */

vi.mock("server-only", () => ({}));

const STUDENT = "11111111-1111-1111-1111-111111111111";
const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";
const SESSION = "dddddddd-0000-4000-8000-000000000001";
const KC = "cccccccc-0000-4000-8000-000000000001";
const TODAY = "2026-12-13";

/** One Course with one KC to learn and an open session; `results` given. */
function createDb(results: FakeRow[] = []) {
  return fakeSupabase({
    userId: STUDENT,
    tables: {
      courses: [
        { id: COURSE, owner: STUDENT, name: "Statistics", language: "English" },
      ],
      materials: [] as FakeRow[],
      material_pages: [] as FakeRow[],
      chunks: [] as FakeRow[],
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
      exercises: [] as FakeRow[],
      exercise_kcs: [] as FakeRow[],
      exercise_chunks: [] as FakeRow[],
      topics: [] as FakeRow[],
      topic_kcs: [] as FakeRow[],
      briefs: [] as FakeRow[],
      exams: [] as FakeRow[],
      chapters: [] as FakeRow[],
      chapter_kcs: [] as FakeRow[],
      sessions: [
        {
          id: SESSION,
          owner: STUDENT,
          course_id: COURSE,
          chapter_id: null,
          started_on: TODAY,
          started_at: "2026-12-13T09:00:00Z",
          finished_at: null,
          self_rating: null,
          question: null,
          chapter_read_at: null,
        },
      ],
      tasks: [] as FakeRow[],
      task_kcs: [] as FakeRow[],
      answers: [] as FakeRow[],
      results,
      session_preparations: [
        { course_id: COURSE, owner: STUDENT, status: "idle" },
      ] as FakeRow[],
      ai_usage: [] as FakeRow[],
    },
    foreignKeys: {
      answers: { task_id: "tasks" },
      results: { answer_id: "answers" },
      task_kcs: { task_id: "tasks" },
    },
    defaults: {
      ai_usage: () => ({ created_at: new Date().toISOString() }),
      tasks: () => ({
        created_at: new Date().toISOString(),
        earlier: false,
        steps: null,
      }),
    },
    functions: {
      // Lets one call through while a preparation runs, as the real one.
      queue_session_preparation: (_args, tables) => {
        const row = tables.session_preparations[0]!;
        if (row.status === "preparing") return false;
        row.status = "preparing";
        return true;
      },
    },
  });
}

let db = createDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));
const start = vi.fn();
vi.mock("workflow/api", () => ({ start }));

const { prepareSession } = await import("./prepare-session");
const { preparePending } = await import("../server/prepare");

/** Mocks `quick-questions`: one question, or a failed call. */
function useQuickModel(fails = false) {
  const seen = { calls: 0 };
  useMockModels({
    tutoring: new MockLanguageModelV4({
      doStream: async (options) => {
        seen.calls += 1;
        if (fails) throw new Error("The model is down.");
        return mockTextModel(
          JSON.stringify({
            questions: [
              {
                question: "What does p = 0.02 say?",
                right: "Data this extreme is rare under H0.",
                wrong: ["H0 is false with 98%."],
                kcs: [1],
              },
            ],
          }),
        ).doStream(options);
      },
    }),
  });
  return () => seen.calls;
}

const prepare = () => prepareSession({ courseId: COURSE, today: TODAY });
const status = () => db.tables.session_preparations[0]!.status;

beforeEach(() => {
  db = createDb();
  db.tables.session_preparations[0]!.status = "preparing";
  start.mockReset();
  silenceLogs("warn", "error");
});

describe("prepareSession", () => {
  test("writes the quick questions a new session needs, then has nothing to do", async () => {
    const calls = useQuickModel();
    await prepare();
    expect(db.tables.tasks).toMatchObject([
      { session_id: SESSION, kind: "quick", owner: STUDENT },
    ]);
    expect(db.tables.task_kcs).toMatchObject([{ kc_id: KC }]);
    expect(status()).toBe("done");

    db.tables.session_preparations[0]!.status = "preparing";
    await prepare();
    expect(calls()).toBe(1);
    expect(status()).toBe("done");
  });

  test("a failed call is tried again, then the preparation fails", async () => {
    const calls = useQuickModel(true);
    await prepare();
    expect(calls()).toBe(2);
    expect(db.tables.tasks).toEqual([]);
    expect(status()).toBe("failed");
  });

  test("two starts at once start one preparation", async () => {
    db.tables.session_preparations[0]!.status = "done";
    const next = {
      step: { kind: "preparing" as const, what: "quick" as const },
      needs: [{ kind: "quick" as const, next: [KC], basics: [] }],
    };
    const client = db as unknown as Supabase;
    const started = await Promise.all([
      preparePending(client, COURSE, TODAY, next),
      preparePending(client, COURSE, TODAY, next),
    ]);
    expect(started.toSorted()).toEqual([false, true]);
    expect(start).toHaveBeenCalledTimes(1);
  });

  test("tasks that fail while the Student reads are prepared when they get there", async () => {
    db.tables.chapters.push({ id: "ch", course_id: COURSE, owner: STUDENT });
    db.tables.chapter_kcs.push({
      chapter_id: "ch",
      kc_id: KC,
      course_id: COURSE,
      position: 0,
    });
    db.tables.sessions[0]!.chapter_id = "ch";
    // The tasks run stores nothing.
    start.mockResolvedValue({ returnValue: Promise.resolve(false) });
    await prepare();
    expect(start).toHaveBeenCalledTimes(2);
    expect(db.tables.session_preparations[0]).toMatchObject({
      status: "done",
      need: null,
    });

    // Go on to the tasks: now the step waits for them, and they come.
    db.tables.sessions[0]!.chapter_read_at = "2026-12-13T10:00:00Z";
    db.tables.session_preparations[0]!.status = "preparing";
    start.mockImplementation(async () => {
      db.tables.tasks.push({
        id: "t1",
        session_id: SESSION,
        course_id: COURSE,
        owner: STUDENT,
        kind: "new",
        earlier: false,
        steps: [],
        created_at: "2026-12-13T10:01:00Z",
      });
      db.tables.task_kcs.push({ task_id: "t1", kc_id: KC, course_id: COURSE });
      return { returnValue: Promise.resolve(true) };
    });
    await prepare();
    expect(status()).toBe("done");
    expect(db.tables.tasks).toMatchObject([{ id: "t1" }]);
  });

  test("tasks the Student waits for fail with their need", async () => {
    db.tables.chapters.push({ id: "ch", course_id: COURSE, owner: STUDENT });
    db.tables.chapter_kcs.push({
      chapter_id: "ch",
      kc_id: KC,
      course_id: COURSE,
      position: 0,
    });
    Object.assign(db.tables.sessions[0]!, {
      chapter_id: "ch",
      chapter_read_at: "2026-12-13T10:00:00Z",
    });
    start.mockResolvedValue({ returnValue: Promise.resolve(false) });
    await prepare();
    expect(db.tables.session_preparations[0]).toMatchObject({
      status: "failed",
      need: { kind: "tasks", groups: [[KC]], earlier: false },
    });
  });
});
