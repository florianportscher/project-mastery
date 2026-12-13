// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { mockTextModel, useMockModels } from "@/lib/ai/testing";
import { silenceLogs } from "@/lib/log-testing";
import { fakeSupabase, type FakeRow } from "@/lib/supabase/testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));

const { writeQuickQuestions } = await import("./quick-questions");

const STUDENT = "11111111-1111-1111-1111-111111111111";
const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";

function createDb() {
  return fakeSupabase({
    userId: STUDENT,
    tables: {
      courses: [{ id: COURSE, owner: STUDENT, language: "German" }],
      materials: [] as FakeRow[],
      kcs: [
        { id: "kc-a", course_id: COURSE, name: "Eigenvalue", description: "λ" },
        { id: "kc-z", course_id: COURSE, name: "Matrix", description: "A" },
      ],
      tasks: [] as FakeRow[],
      task_kcs: [] as FakeRow[],
      ai_usage: [] as FakeRow[],
    },
    defaults: { ai_usage: () => ({ created_at: new Date().toISOString() }) },
  });
}

let db = createDb();
const request = {
  studentId: STUDENT,
  courseId: COURSE,
  sessionId: "session-1",
  next: ["kc-a"],
  basics: ["kc-z"],
};
const write = () =>
  writeQuickQuestions(markAdminClient(db as unknown as Supabase), request);

beforeEach(() => {
  db = createDb();
  silenceLogs("warn");
});

test("stores each question as a task with its choices, the right one and its KCs", async () => {
  const questions = [
    { question: "What is λ?", right: "3", wrong: ["0", "1"], kcs: [1, 2] },
    { question: "Broken", right: "x", wrong: [], kcs: [1] },
  ];
  useMockModels({ tutoring: mockTextModel(JSON.stringify({ questions })) });
  expect(await write()).toBe("written");

  expect(db.tables.tasks).toHaveLength(1);
  const task = db.tables.tasks[0]!;
  expect(task).toMatchObject({
    owner: STUDENT,
    session_id: "session-1",
    kind: "quick",
    statement: "What is λ?",
  });
  const choices = task.choices as string[];
  expect(choices.toSorted()).toEqual(["0", "1", "3"]);
  expect(choices[task.correct_choice as number]).toBe("3");
  expect(db.tables.task_kcs.map((link) => link.kc_id)).toEqual([
    "kc-a",
    "kc-z",
  ]);
  expect(db.tables.ai_usage).toHaveLength(1);
});

test("a call without a valid answer stores nothing", async () => {
  useMockModels({ tutoring: mockTextModel("No JSON.") });
  expect(await write()).toBe("failed");
  expect(db.tables.tasks).toEqual([]);
});
