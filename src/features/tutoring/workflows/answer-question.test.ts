// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import {
  beginTopic,
  changeFile,
  COURSE,
  createTutoringDb,
  EXAM,
  handIn,
  seedPlan,
  seedPrepared,
  STUDENT,
  useAnswers as giveAnswers,
} from "@/features/tutoring/workflows/tutoring-testing";
import { silenceLogs } from "@/lib/log-testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));
let db = createTutoringDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));

const { answerQuestion } = await import("./answer-question");
const { learnTopic } = await import("./learn-topic");

const TALK = "aaaaaaaa-6000-4000-8000-000000000001";
const talk = () => db.tables.sessions.find(({ id }) => id === TALK)!;
const reply = (sent: ReturnType<typeof giveAnswers>) => sent.answer_question;
type Entry = { from: string; text: string };

/** Sends a question and lets the tutor reply to it with these answers. */
async function ask(
  text: string,
  answers: Parameters<typeof giveAnswers>[0]["answer_question"],
) {
  const sent = giveAnswers({ answer_question: answers });
  const row = talk();
  Object.assign(row, {
    turn: (row.turn as number) + 1,
    working: true,
    chat: [
      ...(row.chat as Entry[]),
      { from: "student", text, at: new Date().toISOString() },
    ],
  });
  await answerQuestion(TALK, row.turn as number);
  return reply(sent);
}

/** The exam's page prints a solution beside its problem. */
const printSolution = () =>
  db.tables.chunks.push({
    id: "solution",
    owner: STUDENT,
    course_id: COURSE,
    material_id: EXAM,
    position: 9,
    heading: null,
    label: "solution",
    page_from: 1,
    page_to: 1,
    markdown: "PRINTED SOLUTION",
  });
const openExam = {
  tool: "open",
  input: { document: "D2", from: 1, to: 1 },
};

beforeEach(() => {
  db = createTutoringDb();
  seedPrepared(db);
  db.tables.sessions.push({
    id: TALK,
    owner: STUDENT,
    course_id: COURSE,
    kind: "question",
    topic: "t1",
    step: null,
    turn: 1,
    working: false,
    heartbeat_at: new Date().toISOString(),
    messages: [],
    chat: [],
  });
  silenceLogs("error", "warn");
});

test("the reply reaches the Student, and the conversation goes on as it was sent", async () => {
  seedPlan(db, []);
  const [first] = await ask("Why the mean?", ["It balances."]);
  expect(first).toContain("Why the mean?");
  expect(talk()).toMatchObject({
    working: false,
    chat: [
      { from: "student", text: "Why the mean?" },
      { from: "tutor", text: "It balances." },
    ],
  });
  expect(db.tables.ai_usage[0]).toMatchObject({
    task: "answer_question",
    run_kind: "question",
    run_id: TALK,
  });
  const before = talk().messages as unknown[];
  await ask("And the median?", ["The middle one."]);
  expect((talk().messages as unknown[]).slice(0, 2)).toEqual(before);
  expect(talk().messages).toHaveLength(4);
});

test("while a task is open, no solution is in anything the tutor is sent", async () => {
  seedPlan(db, []);
  printSolution();
  beginTopic(db, "try");
  handIn(db, "");
  Object.assign(db.tables.tasks[0]!, { answer: null, verdict: null });
  const open = await ask("How?", [openExam, "Look at the sum."]);
  expect(open[0]).toContain("THE TASK, STILL OPEN");
  expect(open.join()).not.toContain("THE SOLUTION");
  expect(open.join()).not.toContain("PRINTED SOLUTION");
  expect(open[1]).toContain("stay closed");

  // Answered, but not judged yet.
  Object.assign(db.tables.tasks[0]!, { answer: "3" });
  const waiting = await ask("And?", ["Wait."]);
  expect(waiting[0]).not.toContain("THE SOLUTION");

  Object.assign(db.tables.tasks[0]!, { verdict: "wrong", mistake: "Slip" });
  const closed = await ask("Why wrong?", [openExam, "Because."]);
  expect(closed[0]).toContain("THE SOLUTION is 2");
  expect(closed[0]).toContain("Look at the sum.");
  expect(closed[1]).toContain("PRINTED SOLUTION");
});

test.each(["practise", "read"])(
  "a new task stays open for the tutor at the step %s",
  async (step) => {
    beginTopic(db, step);
    handIn(db, "", {
      kind: "practise",
      answer: null,
      earlier: [{ answer: "4", verdict: "wrong", feedback: "Not the sum." }],
    });
    const [sent] = await ask("How?", ["Think."]);
    expect(sent).toContain("THE TASK, STILL OPEN");
    expect(sent).toContain("Not the sum.");
    expect(sent).not.toContain("THE SOLUTION");
  },
);

test("the tutor knows that they explain from memory, and when they gave up", async () => {
  beginTopic(db, "explain");
  handIn(db, "", { kind: "explain", answer: null, solution: "" });
  const [explaining] = await ask("Help?", ["What do you remember?"]);
  expect(explaining).toContain("They explain this topic from memory");

  Object.assign(
    db.tables.sessions.find(({ kind }) => kind === "topic")!,
    {
      step: "practise",
      working: false,
    },
  );
  handIn(db, "", {
    id: "task-2",
    kind: "practise",
    answer: null,
    given_up_at: new Date().toISOString(),
  });
  const [given] = await ask("Why?", ["Because."]);
  expect(given).toContain("THE TASK, NO LONGER OPEN");
  expect(given).toContain("THE SOLUTION is 2");
});

test("what a tool has shown is out of the conversation once a task is open", async () => {
  seedPlan(db, []);
  printSolution();
  await ask("Problem 1?", [openExam, "A hint."]);
  expect(JSON.stringify(talk().messages)).toContain("PRINTED SOLUTION");
  beginTopic(db, "try");
  handIn(db, "");
  Object.assign(db.tables.tasks[0]!, { answer: null, verdict: null });
  const sent = await ask("How?", ["Think."]);
  expect(sent[0]).toContain("A hint.");
  expect(sent[0]).not.toContain("PRINTED SOLUTION");
});

test("an exam that is kept since then is out of it, with what was said about it", async () => {
  seedPlan(db, []);
  await ask("Problem 1?", [openExam, "ABOUT THE EXAM"]);
  db.tables.course_files = db.tables.course_files.filter(
    ({ name }) => name !== "plan.json",
  );
  seedPlan(db, ["P2"]);
  for (const entry of talk().chat as Array<Entry & { at?: string }>) {
    entry.at = "2026-12-31T00:00:00Z";
  }
  const sent = await ask("Problem 1 again?", [openExam, "It is closed."]);
  expect(sent[0]).toContain("CLOSED TO YOU\\nExam 2025");
  for (const secret of ["ABOUT THE EXAM", "A SECRET STORY"]) {
    expect(sent.join()).not.toContain(secret);
  }
  expect(sent[1]).toContain("Nothing on D2");

  // What was said since then stays when the conversation starts anew.
  Object.assign((talk().chat as Array<Entry & { at?: string }>).at(-2)!, {
    at: "2100-01-02T00:00:00Z",
  });
  beginTopic(db, "try");
  const [later] = await ask("And now?", ["Yes."]);
  expect(later).toContain("It is closed.");
  expect(later).not.toContain("ABOUT THE EXAM");
});

test("before a plan is confirmed, every old exam is closed", async () => {
  const sent = await ask("What is asked?", [openExam, "No idea."]);
  expect(sent.join()).not.toContain("A SECRET STORY");
  expect(sent[1]).toContain("Nothing on D2");
  expect(talk().chat).toHaveLength(2);
});

test("a reply that fails twice says so, and nothing of it is kept", async () => {
  seedPlan(db, []);
  await ask("Why?", [new Error("down"), ""]);
  expect(talk()).toMatchObject({
    working: false,
    messages: [],
    chat: [{ from: "student" }, { from: "app" }],
  });
});

test("a reply to an earlier question changes nothing", async () => {
  seedPlan(db, []);
  Object.assign(talk(), {
    working: true,
    turn: 3,
    chat: [{ from: "student", text: "New" }],
  });
  giveAnswers({ answer_question: ["Old"] });
  await answerQuestion(TALK, 2);
  expect(talk()).toMatchObject({ working: true, chat: [{ text: "New" }] });
});

test("a right answer after a question doesn't finish the topic", async () => {
  seedPlan(db, []);
  const topic = beginTopic(db, "try");
  handIn(db, "2");
  Object.assign(db.tables.tasks[0]!, { helped: true });
  giveAnswers({
    check_answer: [
      "=== VERDICT ===\nverdict: correct\n=== TO THE STUDENT ===\nRight.",
    ],
  });
  const row = db.tables.sessions[topic - 1]!;
  await learnTopic(row.id as string, 1, { kind: "answer" });
  expect(row).toMatchObject({ step: "helped", working: false });
});

const EXERCISE = {
  try_task: ["=== TASK ===\nCompute it.\n=== SOURCE ===\nnone"],
  solve: ["=== FLAW ===\nnone\n=== RESULT ===\n2"],
};

test("while the task is still being found, every solution is closed already", async () => {
  seedPlan(db, []);
  printSolution();
  beginTopic(db, "try");
  const sent = await ask("Solve problem 1", [openExam, "A hint."]);
  expect(sent[0]).toContain("Treat every exercise as if it were this task");
  expect(sent.join()).not.toContain("PRINTED SOLUTION");
});

test("a task begun during a reply closes the solutions for its next step", async () => {
  seedPlan(db, []);
  printSolution();
  const sent = await ask("Solve problem 1", (last: string) => {
    if (last.includes("Solve problem 1")) {
      beginTopic(db, "try");
      return openExam;
    }
    return "A hint.";
  });
  expect(sent[1]).not.toContain("PRINTED SOLUTION");
});

test.each([
  ["still being answered", { working: true }, 0, true],
  ["answered meanwhile", { working: false }, 60_000, true],
  ["answered long before", { working: false }, -60_000, false],
])("a question %s when the task is given", async (_, over, ago, helped) => {
  seedPlan(db, []);
  Object.assign(talk(), over, {
    heartbeat_at: new Date(Date.now() + ago).toISOString(),
  });
  beginTopic(db, "try");
  giveAnswers(EXERCISE);
  const row = db.tables.sessions.find(({ kind }) => kind === "topic")!;
  await learnTopic(row.id as string, 1, { kind: "task" });
  expect(db.tables.tasks).toHaveLength(1);
  expect(db.tables.tasks[0]!.helped ?? false).toBe(helped);
});

test("while a plan is being changed, a task made from an exam is closed too", async () => {
  seedPlan(db, []);
  beginTopic(db, "chapter");
  handIn(db, "3");
  Object.assign(db.tables.tasks[0]!, {
    verdict: "wrong",
    material_ids: [EXAM],
  });
  changeFile(db, "plan.json", { confirmed: false });
  const sent = await ask("Why?", ["It is closed."]);
  expect(sent[0]).toContain("CLOSED TO YOU\\nExam 2025");
  expect(sent[0]).not.toContain("THE SOLUTION");
});

test("an exam that isn't relevant counts for nothing, but can be asked about", async () => {
  seedPlan(db, []);
  changeFile(db, "plan.json", { notRelevant: ["P2"] });
  const sent = await ask("Problem 1 of the exam?", [openExam, "A hint."]);
  expect(sent[0]).not.toContain("In the old exams");
  expect(sent[0]).toContain("EXERCISES THAT TEST IT\\nnone");
  expect(sent[0]).toContain("= Exam 2025");
  expect(sent[1]).not.toContain("Nothing on D2");
});
