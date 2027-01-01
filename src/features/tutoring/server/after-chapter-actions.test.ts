// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import {
  COURSE,
  createTutoringDb,
  handIn,
  seedPlan,
  seedPrepared,
  STUDENT,
} from "@/features/tutoring/workflows/tutoring-testing";
import type { Supabase } from "@/lib/supabase/types";
import { silenceLogs } from "@/lib/log-testing";

let db = createTutoringDb({ owner: STUDENT });
const startWorkflow = vi.fn<(...args: unknown[]) => Promise<unknown>>();

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/user", () => ({
  getUser: async () => ({ id: STUDENT, email: undefined }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));
vi.mock("workflow/api", () => ({ start: startWorkflow }));

const {
  answerTask,
  beginExplaining,
  giveUpTask,
  leaveTopic,
  noteChapterOpened,
  readAgain,
  requestChapter,
  requestTask,
  retryTopic,
  startTopic,
} = await import("./actions");
const { getTopicsBegun, getTopicState } = await import("./topic");

const input = { courseId: COURSE, topicId: "t1" };
const TASK = "aaaaaaaa-7000-4000-8000-000000000001";
const jobs = () =>
  startWorkflow.mock.calls.map(
    ([, args]) => (args as [string, number, { kind: string }])[2].kind,
  );
const session = () => db.tables.sessions[0]!;
const events = () => db.tables.events.map(({ type }) => type);
/** The tutor is done with the turn. */
const rest = (over: object = {}) =>
  Object.assign(session(), { working: false }, over);
/** A new task that is open. */
const giveTask = (over: object = {}) =>
  handIn(db, "", {
    id: TASK,
    kind: "practise",
    source: null,
    answer: null,
    answered_at: null,
    ...over,
  });

beforeEach(() => {
  db = createTutoringDb({ owner: STUDENT });
  seedPrepared(db);
  seedPlan(db, ["P2"]);
  startWorkflow.mockReset().mockResolvedValue({});
  silenceLogs("error");
});

/** The topic t1 is begun and at this step, with nobody at work. */
const at = async (step: string) => {
  await startTopic({ ...input, with: "chapter" });
  rest({ step });
  startWorkflow.mockClear();
  db.tables.events.length = 0;
};
const page = async () => (await getTopicState(COURSE, "t1"))!;

test("after the chapter the Student explains the topic, which needs no model", async () => {
  await at("chapter");
  await beginExplaining(input);
  await beginExplaining(input);

  expect(session().step).toBe("explain");
  expect((await page()).tasks).toEqual([
    expect.objectContaining({ kind: "explain", text: "What is typical?" }),
  ]);
  await readAgain(input);
  expect(session().step).toBe("chapter");
  await beginExplaining(input);
  expect(db.tables.tasks).toHaveLength(1);
  expect(startWorkflow).not.toHaveBeenCalled();
  expect((await page()).failure).toBeNull();

  const { id } = (await page()).tasks[0]!;
  await answerTask({ ...input, taskId: id, answer: "The middle" });
  expect(jobs()).toEqual(["answer"]);
});

test("explaining can be skipped for a new task", async () => {
  await at("chapter");
  await beginExplaining(input);
  await requestTask(input);

  expect(db.tables.tasks[0]!.given_up_at).not.toBeNull();
  expect(session()).toMatchObject({ step: "practise", working: true });
  expect(jobs()).toEqual(["task"]);
  expect(events()).toEqual(["explanation_begun", "explanation_skipped"]);
});

test("explaining starts only where the page offers it", async () => {
  await at("practise");
  giveTask();
  expect((await beginExplaining(input)).ok).toBe(false);
  expect(db.tables.tasks).toHaveLength(1);
});

test("a task that was left is gone on with, and no second one is made", async () => {
  await at("practise");
  giveTask();
  await leaveTopic(input);
  expect(session().step).toBe("read");

  await requestTask(input);

  expect(session().step).toBe("practise");
  expect(startWorkflow).not.toHaveBeenCalled();
  expect(db.tables.tasks).toHaveLength(1);
});

test("leaving takes what failed with it", async () => {
  await at("practise");
  rest({ failure: "No good task was found." });
  await leaveTopic(input);
  expect((await page()).failure).toBeNull();
});

test("the chapter counts as help with an open task", async () => {
  await at("practise");
  giveTask();
  await noteChapterOpened(input);
  expect(db.tables.tasks[0]!.helped).toBe(true);
  expect(events()).toEqual(["chapter_reopened"]);
});

test("the solution is shown once a task is given up, and another can follow", async () => {
  await at("practise");
  giveTask({
    solution: "=== RESULT ===\n2\n=== SOLUTION ===\nAdd and halve.",
  });
  expect(JSON.stringify(await page())).not.toContain("Add and halve.");

  await giveUpTask({ ...input, taskId: TASK });

  expect((await page()).tasks[0]).toMatchObject({
    isGivenUp: true,
    solution: "Add and halve.",
  });
  expect((await page()).failure).toBeNull();
  expect((await answerTask({ ...input, taskId: TASK, answer: "2" })).ok).toBe(
    false,
  );
  await requestTask(input);
  expect(jobs()).toEqual(["task"]);
});

test("a first try can't be given up for its solution", async () => {
  await startTopic({ ...input, with: "try" });
  rest();
  giveTask({ kind: "try" });
  expect((await giveUpTask({ ...input, taskId: TASK })).ok).toBe(false);
  expect(db.tables.tasks[0]!.given_up_at).toBeNull();
});

test("a new task that was never found can be asked for again", async () => {
  await at("practise");
  expect((await page()).failure).not.toBeNull();
  await retryTopic(input);
  expect(jobs()).toEqual(["task"]);
});

test("an answer that was never judged is judged when the task is gone on with", async () => {
  await at("practise");
  giveTask({ answer: "2" });
  rest({ failure: "The limit is reached." });
  await leaveTopic(input);
  await requestTask(input);
  expect(jobs()).toEqual(["answer"]);
  expect(session().step).toBe("practise");
});

test("no chapter is written over a new task that is still open", async () => {
  await at("read");
  giveTask();
  expect((await requestChapter(input)).ok).toBe(false);
  expect(session().step).toBe("read");
});

test("an explanation that can't be checked can be read up again or skipped", async () => {
  await at("explain");
  giveTask({ kind: "explain", answer: "x" });
  rest({ failure: "The limit is reached." });
  await readAgain(input);
  expect(session()).toMatchObject({ step: "chapter", failure: null });
  await beginExplaining(input);
  expect(db.tables.tasks).toHaveLength(2);
  await requestTask(input);
  expect(jobs()).toEqual(["task"]);
});

test("trying again looks for the task after one that is over, and clears a failed note", async () => {
  await at("practise");
  giveTask({ given_up_at: new Date().toISOString() });
  rest({ failure: "No good task was found." });
  await retryTopic(input);
  expect(jobs()).toEqual(["task"]);

  db.tables.course_files.push({
    course_id: COURSE,
    owner: STUDENT,
    name: "chapters/t1.md",
    content: "# Mean",
  });
  rest({ step: "helped", failure: "The limit is reached." });
  await retryTopic(input);
  expect(session().failure).toBeNull();
  expect(jobs()).toEqual(["task"]);
});

test("a topic finished by explaining it can have a task, and stays finished", async () => {
  await at("solved");
  handIn(db, "Add and halve", { kind: "explain", verdict: "correct" });
  // A full topic is finished by a task, and needs no other one.
  expect((await requestTask(input)).ok).toBe(false);
  db.tables.course_files.push({
    course_id: COURSE,
    owner: STUDENT,
    name: "chapters/t1-guide.json",
    content: JSON.stringify({ isOverview: true, questions: ["What is it?"] }),
  });
  expect((await page()).guide).toMatchObject({ questions: ["What is it?"] });

  expect((await requestTask(input)).ok).toBe(true);
  expect(jobs()).toEqual(["task"]);
  expect(session().step).toBe("practise");
  rest();
  giveTask();
  // Neither the list nor the choice of the next topic takes it for open.
  const { steps } = await getTopicsBegun(db as unknown as Supabase, COURSE);
  expect(steps.get("t1")).toBe("solved");
  await leaveTopic(input);
  expect(session().step).toBe("solved");
  // The one that was left is gone on with.
  await requestTask(input);
  expect(session().step).toBe("practise");
  expect(jobs()).toEqual(["task"]);
});
