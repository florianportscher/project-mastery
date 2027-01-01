// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  beginTopic,
  COURSE,
  createTutoringDb,
  handIn,
  seedPlan,
  seedPrepared,
  SESSION,
  STUDENT,
  useAnswers,
} from "@/features/tutoring/workflows/tutoring-testing";
import { silenceLogs } from "@/lib/log-testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));
let db = createTutoringDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));

const { learnTopic } = await import("./learn-topic");
const { storeVerdict } = await import("./task-steps");

const session = () => db.tables.sessions[0]!;
const TASK = "=== TASK ===\nCompute the mean of 1 and 3.\n=== SOURCE ===\nnone";
const SOLVED =
  "=== FLAW ===\nnone\n=== RESULT ===\n2\n=== SOLUTION ===\nAdd and halve.";

beforeEach(() => {
  db = createTutoringDb();
  seedPrepared(db);
  seedPlan(db, ["P2"]);
  silenceLogs("error", "warn");
});

describe("a new task after the chapter", () => {
  const verdict = (word: string) =>
    `=== VERDICT ===\nverdict: ${word}\nplace: -\nmistake: They added only.\n=== TO THE STUDENT ===\nNot the sum.`;
  const practise = { kind: "practise", id: "task-2" };

  test("knows the chapter and everything done before, and is its own kind", async () => {
    beginTopic(db, "practise");
    handIn(db, "4", { verdict: "wrong", mistake: "They added only." });
    handIn(db, "It is the middle", {
      id: "said",
      kind: "explain",
      text: "What is typical?",
      verdict: "unclear",
      mistake: "Why one halves.",
    });
    db.tables.course_files.push({
      course_id: COURSE,
      owner: STUDENT,
      name: "chapters/t1.md",
      content: "Ana and Ben share 4 apples.",
    });
    const next = TASK.replace("1 and 3", "5 and 9");
    const sent = useAnswers({ next_task: [next], solve: [SOLVED] });

    await learnTopic(SESSION, 1, { kind: "task" });

    for (const part of [
      "Ana and Ben share 4 apples.",
      "Compute the mean of 1 and 3.",
      "They added only.",
      "It is the middle",
      "Why one halves.",
    ]) {
      expect(sent.next_task[0]).toContain(part);
    }
    expect(sent.next_task[0]).not.toContain("THE SOLUTION");
    expect(db.tables.tasks.at(-1)).toMatchObject({
      kind: "practise",
      text: "Compute the mean of 5 and 9.",
    });
    expect(session()).toMatchObject({ step: "practise", working: false });
  });

  test("that is solved alone finishes the topic", async () => {
    beginTopic(db, "practise");
    handIn(db, "2", practise);
    useAnswers({ check_answer: [verdict("correct")] });
    await learnTopic(SESSION, 1, { kind: "answer" });
    expect(session()).toMatchObject({ step: "solved", working: false });
  });

  test("stays open after a wrong answer, and is then solved with help", async () => {
    beginTopic(db, "practise");
    handIn(db, "4", practise);
    const sent = useAnswers({
      check_answer: [verdict("wrong"), verdict("correct")],
    });

    await learnTopic(SESSION, 1, { kind: "answer" });
    const task = db.tables.tasks[0]!;
    expect(task).toMatchObject({
      answer: null,
      verdict: null,
      helped: true,
      earlier: [{ answer: "4", verdict: "wrong", feedback: "Not the sum." }],
    });
    expect(session()).toMatchObject({ step: "practise", working: false });

    Object.assign(task, { answer: "2" });
    session().working = true;
    await learnTopic(SESSION, 1, { kind: "answer" });
    expect(sent.check_answer[1]).toContain("What they were told: Not the sum.");
    expect(session()).toMatchObject({ step: "helped", working: false });
  });

  test("an answer that is only unclear costs nothing", async () => {
    beginTopic(db, "practise");
    handIn(db, "Two?", practise);
    useAnswers({ check_answer: [verdict("unclear")] });
    await learnTopic(SESSION, 1, { kind: "answer" });
    expect(db.tables.tasks[0]).toMatchObject({ answer: null, helped: false });
  });

  test("a verdict that is stored twice counts once", async () => {
    beginTopic(db, "practise");
    handIn(db, "4", practise);
    const said = {
      verdict: "wrong",
      mistake: "",
      feedback: "Not the sum.",
    } as const;
    const run = { sessionId: SESSION, turn: 1 };
    await storeVerdict(run, "task-2", said);
    session().working = true;
    await storeVerdict(run, "task-2", said);
    expect(db.tables.tasks[0]!.earlier).toHaveLength(1);
  });
});

describe("an explanation", () => {
  const said = (word: string) =>
    `=== VERDICT ===\nverdict: ${word}\nplace: -\nmistake: Why one halves.\n=== TO THE STUDENT ===\nAnd why does one halve?`;
  const explaining = {
    id: "said",
    kind: "explain",
    text: "What is typical?",
    solution: "",
  };

  test("with a gap is asked further, without a new task yet", async () => {
    beginTopic(db, "explain");
    handIn(db, "One adds them", explaining);
    const sent = useAnswers({ check_explanation: [said("gap")] });

    await learnTopic(SESSION, 1, { kind: "answer" });

    expect(sent.check_explanation[0]).toContain("CAN ANSWER YOU ONCE MORE");
    expect(db.tables.tasks).toEqual([
      expect.objectContaining({
        answer: null,
        helped: false,
        earlier: [
          {
            answer: "One adds them",
            verdict: "unclear",
            feedback: "And why does one halve?",
          },
        ],
      }),
    ]);
    expect(session()).toMatchObject({ step: "explain", working: false });
  });

  const before = { answer: "x", verdict: "unclear", feedback: "Why?" };
  test.each([
    ["complete", "correct", [], "CAN ANSWER YOU ONCE MORE"],
    ["false", "wrong", [before, before], "THEIR LAST ANSWER"],
  ])(
    "that is %s leads on to a new task in the same turn",
    async (word, verdict, earlier, told) => {
      beginTopic(db, "explain");
      handIn(db, "Add and halve", { ...explaining, earlier });
      const sent = useAnswers({
        check_explanation: [said(word)],
        next_task: [TASK],
        solve: [SOLVED],
      });

      await learnTopic(SESSION, 1, { kind: "answer" });

      expect(sent.check_explanation[0]).toContain(told);
      expect(db.tables.tasks[0]).toMatchObject({ verdict });
      expect(db.tables.tasks[1]).toMatchObject({ kind: "practise" });
      expect(session()).toMatchObject({ step: "practise", working: false });
    },
  );

  const guide = (isOverview: boolean) =>
    db.tables.course_files.push({
      course_id: COURSE,
      owner: STUDENT,
      name: "chapters/t1-guide.json",
      content: JSON.stringify({ isOverview, questions: ["What goes in?"] }),
    });

  test("is judged by the questions beside the field", async () => {
    guide(false);
    beginTopic(db, "explain");
    handIn(db, "One adds them", explaining);
    const sent = useAnswers({ check_explanation: [said("gap")] });
    await learnTopic(SESSION, 1, { kind: "answer" });
    expect(sent.check_explanation[0]).toContain(
      "THE QUESTIONS BESIDE THEIR PAGE\\nWhat goes in?",
    );
  });

  test.each([[[]], [[before, before]]])(
    "that is complete finishes an overview, however often the tutor asked back",
    async (earlier) => {
      guide(true);
      beginTopic(db, "explain");
      handIn(db, "Add and halve", { ...explaining, earlier });
      useAnswers({ check_explanation: [said("complete")] });
      await learnTopic(SESSION, 1, { kind: "answer" });
      expect(session()).toMatchObject({ step: "solved", working: false });
      expect(db.tables.tasks).toHaveLength(1);
      expect(db.tables.events.at(-1)).toMatchObject({
        data: { kind: "explain", finished: true },
      });
    },
  );

  test("with a gap at its end leads on from an overview too", async () => {
    guide(true);
    beginTopic(db, "explain");
    handIn(db, "No idea", { ...explaining, earlier: [before, before] });
    useAnswers({
      check_explanation: [said("gap")],
      next_task: [TASK],
      solve: [SOLVED],
    });
    await learnTopic(SESSION, 1, { kind: "answer" });
    expect(session()).toMatchObject({ step: "practise", working: false });
  });

  test("that finished an overview still does after a task solved with help", async () => {
    guide(true);
    beginTopic(db, "practise");
    handIn(db, "Add", {
      ...explaining,
      verdict: "correct",
      created_at: "2026-12-31T00:00:00.000Z",
    });
    handIn(db, "2", { id: "task-2", kind: "practise", helped: true });
    useAnswers({
      check_answer: [
        "=== VERDICT ===\nverdict: correct\n=== TO THE STUDENT ===\nYes.",
      ],
    });
    await learnTopic(SESSION, 1, { kind: "answer" });
    expect(session()).toMatchObject({ step: "solved", working: false });
  });
});
