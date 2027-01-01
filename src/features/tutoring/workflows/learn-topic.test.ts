// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  answersModel,
  beginTopic,
  changeFile,
  COURSE,
  createTutoringDb,
  EXAM,
  fileOf,
  handIn,
  seedPlan,
  seedPrepared,
  SESSION,
  STUDENT,
  useAnswers,
} from "@/features/tutoring/workflows/tutoring-testing";
import type { CourseMap } from "@/features/tutoring/domain/course-map";
import type { AiTask } from "@/lib/ai/models";
import { silenceLogs } from "@/lib/log-testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));
let db = createTutoringDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));
const runPython = vi.hoisted(() => vi.fn());
vi.mock("@/lib/python/run-python", () => ({
  runPython,
  PYTHON_LIMIT_MS: 50_000,
}));

const { learnTopic } = await import("./learn-topic");
const { storePassage } = await import("./topic-steps");

type Answers = Parameters<typeof answersModel>[0];
const session = () => db.tables.sessions[0]!;
const events = () => db.tables.events.map(({ type }) => type);

const TASK = "=== TASK ===\nCompute the mean of 1 and 3.\n=== SOURCE ===\nnone";
const SOLVED =
  "=== FLAW ===\nnone\n=== RESULT ===\n2\n=== SOLUTION ===\nAdd and halve.";
const NO_PROBLEMS = "=== PROBLEMS ===\nnone\n=== CUT ===\nnone";
const CHAPTER = `# The mean

Ana and Ben share 4 apples. [[Script p. 1]]

Each gets 3.`;
const chapterAnswers = (over: Partial<Record<AiTask, Answers>> = {}) => ({
  chapter_sources: [
    "=== USE ===\nD1.1 | core | the definition\n=== MISSING ===\n- why halve?",
  ],
  chapter_plan: ["=== GAIN ===\nShare.\n=== PARTS ===\npart: How many each?"],
  chapter_write: [`=== CHAPTER ===\n${CHAPTER}`],
  chapter_reader: [NO_PROBLEMS],
  ...over,
});
const found = (quote: string, weight = "serious") =>
  `=== PROBLEMS ===\nquote: ${quote}\nproblem: It is 2.\ncorrect: Each gets 2.\nweight: ${weight}`;

const begin = (step: string) => beginTopic(db, step);
/** Switches the check of the facts on, as a developer can. */
function checkFacts() {
  db.tables.profiles.push({ id: STUDENT, developer: true });
  db.tables.ai_task_settings.push({
    owner: STUDENT,
    task: "chapter_facts",
    model_id: null,
    effort: null,
    instructions: null,
    enabled: true,
  });
}
const hand = (answer: string) => handIn(db, answer);

beforeEach(() => {
  db = createTutoringDb();
  seedPrepared(db);
  seedPlan(db, ["P2"]);
  runPython.mockReset().mockResolvedValue({ ok: true, text: "PYTHON SAYS 2" });
  silenceLogs("error", "warn");
});

describe("a task", () => {
  test("is solved by another call before the Student gets it", async () => {
    begin("try");
    const sent = useAnswers({ try_task: [TASK], solve: [SOLVED] });

    await learnTopic(SESSION, 1, { kind: "task" });

    expect(db.tables.tasks).toEqual([
      expect.objectContaining({
        topic: "t1",
        text: "Compute the mean of 1 and 3.",
        source: null,
        solution: expect.stringContaining("Add and halve."),
      }),
    ]);
    expect(session()).toMatchObject({
      step: "try",
      working: false,
      failure: null,
    });
    expect(sent.solve[0]).toContain("Compute the mean of 1 and 3.");
    // The Student may read their events, and never the solution.
    expect(JSON.stringify(db.tables.events)).not.toContain("Add and halve.");
    // The old exam is kept for the end: no call may see its tasks.
    expect(sent.try_task[0]).toContain("The mean is");
    expect(sent.try_task[0] + sent.solve[0]!).not.toMatch(
      /Problem 1|Exam 2025/,
    );
  });

  test("remembers the exam it may come from, and is stored once", async () => {
    const plan = db.tables.course_files.find(
      ({ name }) => name === "plan.json",
    )!;
    plan.content = String(plan.content).replace('["P2"]', "[]");
    begin("try");
    useAnswers({ try_task: [TASK, TASK], solve: [SOLVED, SOLVED] });
    await learnTopic(SESSION, 1, { kind: "task" });
    // The step that stored it died before its end, so it runs again.
    session().working = true;
    await learnTopic(SESSION, 1, { kind: "task" });

    expect(db.tables.tasks).toHaveLength(1);
    // Not the script: nothing of it can be kept for the end.
    expect(db.tables.tasks[0]!.material_ids).toEqual([EXAM]);
  });

  test("comes from no exam that isn't relevant, and nothing counts it", async () => {
    changeFile(db, "plan.json", { keptParts: [], notRelevant: ["P2"] });
    begin("try");
    const sent = useAnswers({ try_task: [TASK], solve: [SOLVED] });
    await learnTopic(SESSION, 1, { kind: "task" });

    expect(sent.try_task[0]).toContain("The mean is");
    expect(sent.try_task[0] + sent.solve[0]!).not.toMatch(
      /Problem 1|Exam 2025|old exams/,
    );
    expect(db.tables.tasks[0]!.material_ids).toEqual([]);
  });

  test("with a flaw is never given: the next one is told why", async () => {
    begin("try");
    const flawed = SOLVED.replace("none", "A value is missing.");
    const sent = useAnswers({
      try_task: [TASK, TASK.replace("1 and 3", "2 and 4")],
      solve: [flawed, SOLVED],
    });

    await learnTopic(SESSION, 1, { kind: "task" });

    expect(sent.try_task[1]).toContain("A value is missing.");
    expect(db.tables.tasks.map(({ text }) => text)).toEqual([
      "Compute the mean of 2 and 4.",
    ]);
  });

  test("that is flawed twice ends with a reason", async () => {
    begin("try");
    const flawed = SOLVED.replace("none", "A value is missing.");
    useAnswers({ try_task: [TASK, TASK], solve: [flawed, flawed] });

    await learnTopic(SESSION, 1, { kind: "task" });

    expect(db.tables.tasks).toEqual([]);
    expect(session()).toMatchObject({
      working: false,
      failure: "No good task was found for this topic.",
    });
  });
});

describe("an answer", () => {
  const verdict = (word: string) =>
    `=== VERDICT ===\nverdict: ${word}\nplace: 4\nmistake: They added only.\n=== TO THE STUDENT ===\nYou wrote "4".`;

  test("that is right finishes the topic without a chapter", async () => {
    begin("try");
    hand("2, since (1+3)/2 = 2");
    const sent = useAnswers({ check_answer: [verdict("correct")] });

    await learnTopic(SESSION, 1, { kind: "answer" });

    expect(sent.check_answer[0]).toContain("THE SOLUTION is 2");
    expect(session()).toMatchObject({ step: "solved", working: false });
    expect(db.tables.tasks[0]).toMatchObject({
      verdict: "correct",
      feedback: 'You wrote "4".',
    });
    expect(events()).toEqual(["answer_checked"]);
    expect(JSON.stringify(db.tables.events)).not.toContain("added only");
  });

  test.each(["wrong", "unclear"])(
    "that is %s leads to a chapter about what went wrong",
    async (word) => {
      begin("try");
      hand("4");
      const sent = useAnswers({
        check_answer: [verdict(word)],
        ...chapterAnswers(),
      });

      await learnTopic(SESSION, 1, { kind: "answer" });

      expect(db.tables.tasks[0]).toMatchObject({ verdict: word });
      expect(session()).toMatchObject({ step: "chapter", working: false });
      expect(sent.chapter_plan[0]).toContain("They added only.");
      expect(sent.chapter_write[0]).not.toContain("THE SOLUTION");
      expect(fileOf(db, "chapters/t1.md")).toBe(CHAPTER);
      expect(events()).toEqual(["answer_checked", "chapter_written"]);
    },
  );
});

describe("a chapter", () => {
  test("rests on the passages that were looked up, with what Python calculated", async () => {
    begin("chapter");
    const sent = useAnswers(
      chapterAnswers({
        chapter_sources: [
          { tool: "search", input: { words: "variance" } },
          "=== USE ===\nD1.1-D1.2 | core | both",
        ],
        chapter_plan: [
          { tool: "python", input: { code: "print(2)" } },
          "=== PARTS ===\npart: How many each?",
        ],
      }),
    );

    await learnTopic(SESSION, 1, { kind: "chapter" });

    expect(sent.chapter_sources[1]).toContain("(D1.2) Script p. 30");
    expect(sent.chapter_plan[1]).toContain("PYTHON SAYS 2");
    expect(runPython).toHaveBeenCalledExactlyOnceWith("print(2)");
    expect(fileOf(db, "chapters/t1-sources.md")).toContain("The variance.");
    expect(db.tables.ai_usage[0]).toMatchObject({
      run_kind: "topic",
      run_id: SESSION,
    });
  });

  test("knows nothing of a task whose exam is kept for the end since", async () => {
    begin("chapter");
    hand("The answer 4");
    Object.assign(db.tables.tasks[0]!, { material_ids: [EXAM] });
    const sent = useAnswers(chapterAnswers());

    await learnTopic(SESSION, 1, { kind: "chapter" });

    expect(fileOf(db, "chapters/t1.md")).toBeDefined();
    expect(JSON.stringify(sent)).not.toContain("Compute the mean of 1 and 3.");
    expect(JSON.stringify(sent)).not.toContain("The answer 4");
  });

  test("without a usable choice rests on the topic's own pages", async () => {
    begin("chapter");
    useAnswers(
      chapterAnswers({ chapter_sources: ["=== USE ===\nD9.9 | core"] }),
    );

    await learnTopic(SESSION, 1, { kind: "chapter" });

    expect(fileOf(db, "chapters/t1-sources.md")).toContain("The mean is");
  });

  test("is written again only when the reader got stuck", async () => {
    begin("chapter");
    const better = CHAPTER.replace("Each gets 3.", "Four shared by two is 2.");
    const sent = useAnswers(
      chapterAnswers({
        chapter_write: [
          `=== CHAPTER ===\n${CHAPTER}`,
          `=== CHAPTER ===\n${better}`,
        ],
        chapter_reader: [found("Each gets 3.")],
      }),
    );

    await learnTopic(SESSION, 1, { kind: "chapter" });

    expect(sent.chapter_write[1]).toContain("(serious)");
    expect(fileOf(db, "chapters/t1.md")).toBe(better);
  });

  test.each([
    ["are corrected", "Each gets 2."],
    ["stay when the correction leaves half a formula", "Each gets $$ 2."],
    ["stay when the correction breaks a formula", "Each gets $\\frac{4}$."],
  ])("small findings and cuts %s, without a second version", async (_, now) => {
    begin("chapter");
    const cut = '=== CUT ===\n- "Ana and Ben" | said twice';
    const sent = useAnswers(
      chapterAnswers({
        chapter_reader: [`${found("Each gets 3.", "small")}\n${cut}`],
        chapter_correct: [
          `=== REPLACE ===\nEach gets 3.\n=== WITH ===\n${now}`,
        ],
      }),
    );

    await learnTopic(SESSION, 1, { kind: "chapter" });

    expect(sent.chapter_write).toHaveLength(1);
    expect(sent.chapter_correct[0]).toContain("quote: Ana and Ben");
    expect(fileOf(db, "chapters/t1.md")).toBe(
      now.includes("$") ? CHAPTER : CHAPTER.replace("Each gets 3.", now),
    );
  });

  const OVERVIEW =
    "=== KIND ===\noverview\n=== PARTS ===\npart: What is there?\nfacts: THE PLANNER'S SENTENCE\nshow: none\n=== QUESTIONS TO EXPLAIN ALONG ===\n1. What is there?\n- What is it for?";
  const guide = () =>
    JSON.parse(fileOf(db, "chapters/t1-guide.json")!) as unknown;

  test("of an overview has no reader, and its questions are kept", async () => {
    begin("chapter");
    const sent = useAnswers(chapterAnswers({ chapter_plan: [OVERVIEW] }));

    await learnTopic(SESSION, 1, { kind: "chapter" });

    expect(sent.chapter_reader).toEqual([]);
    expect(sent.chapter_write[0]).toContain("400 to 600 words");
    expect(sent.chapter_write[0]).toContain("part: What is there?");
    expect(sent.chapter_write[0]).not.toContain("THE PLANNER'S SENTENCE");
    expect(guide()).toEqual({
      isOverview: true,
      questions: ["What is there?", "What is it for?"],
    });
  });

  test("with an exercise that counts fully is no overview, whatever the plan says", async () => {
    const map = JSON.parse(fileOf(db, "map.json")!) as CourseMap;
    const [exam, question] = [map.parts[1]!, map.questions[0]!];
    changeFile(db, "map.json", {
      parts: [...map.parts, { ...exam, id: "P3", kind: "exercises" }],
      questions: [...map.questions, { ...question, id: "q2", part: "P3" }],
    });
    begin("chapter");
    const sent = useAnswers(chapterAnswers({ chapter_plan: [OVERVIEW] }));

    await learnTopic(SESSION, 1, { kind: "chapter" });

    expect(sent.chapter_plan[0]).toContain("it is no overview");
    expect(sent.chapter_reader).toHaveLength(1);
    expect(guide()).toMatchObject({ isOverview: false });
  });

  test("that is treated briefly has no reader, but is cut when it is too long", async () => {
    changeFile(db, "plan.json", { briefly: ["t1"] });
    begin("chapter");
    const long = `${CHAPTER}\n\n${"word ".repeat(900)}`;
    const sent = useAnswers(
      chapterAnswers({
        chapter_write: [
          `=== CHAPTER ===\n${long}`,
          `=== CHAPTER ===\n${CHAPTER}\n\n${"word ".repeat(600)}`,
        ],
      }),
    );

    await learnTopic(SESSION, 1, { kind: "chapter" });

    expect(sent.chapter_reader).toEqual([]);
    expect(sent.chapter_write[1]).toContain("500 to 800 words");
  });

  test("has no check of its facts unless a developer switches it on", async () => {
    begin("chapter");
    const sent = useAnswers(chapterAnswers({ chapter_facts: [NO_PROBLEMS] }));

    await learnTopic(SESSION, 1, { kind: "chapter" });

    expect(sent.chapter_facts).toEqual([]);
    expect(fileOf(db, "chapters/t1.md")).toBe(CHAPTER);
  });

  test("a false statement is corrected and checked again", async () => {
    checkFacts();
    begin("chapter");
    useAnswers(
      chapterAnswers({
        chapter_facts: [found("Each gets 3."), NO_PROBLEMS],
        chapter_correct: [
          "=== PROBLEM 1 ===\ndecision: repair\n=== REPLACE ===\nEach gets 3.\n=== WITH ===\nEach gets 2.",
        ],
      }),
    );

    await learnTopic(SESSION, 1, { kind: "chapter" });

    expect(fileOf(db, "chapters/t1.md")).toBe(CHAPTER.replace("3.", "2."));
  });

  test("what stays in doubt is marked", async () => {
    checkFacts();
    begin("chapter");
    useAnswers(
      chapterAnswers({
        chapter_facts: [found("Each gets 3."), found("Each gets 3.")],
        chapter_correct: ["=== PROBLEM 1 ===\ndecision: keep"],
      }),
    );

    await learnTopic(SESSION, 1, { kind: "chapter" });

    expect(fileOf(db, "chapters/t1.md")).toContain(
      "Each gets 3. [[uncertain]]",
    );
  });

  test("a call that fails is made once more, then the Student can try again", async () => {
    begin("chapter");
    useAnswers(
      chapterAnswers({ chapter_plan: [new Error("down"), "no form"] }),
    );

    await learnTopic(SESSION, 1, { kind: "chapter" });

    expect(session()).toMatchObject({
      step: "chapter",
      working: false,
      failure: "The AI gave no usable answer. Please try again.",
    });
    expect(fileOf(db, "chapters/t1.md")).toBeUndefined();
    expect(events()).toEqual(["topic_failed"]);
  });

  test("of a turn that is over changes nothing", async () => {
    begin("chapter");
    session().turn = 2;
    useAnswers({});

    await learnTopic(SESSION, 1, { kind: "chapter" });

    expect(session()).toMatchObject({ turn: 2, working: true });
    expect(db.tables.ai_usage).toEqual([]);
  });
});

describe("a marked passage", () => {
  const job = {
    kind: "passage",
    passage: "Each gets 3.",
    mark: "wrong",
    note: "Isn't it 2?",
  } as const;
  const changed =
    "=== DECISION ===\nreplace\n=== PASSAGE ===\nEach gets 2.\n\nCount them.\n=== REPLY ===\nYou are right.";
  beforeEach(() => {
    begin("chapter");
    const file = (name: string, content: string) =>
      db.tables.course_files.push({
        course_id: COURSE,
        owner: STUDENT,
        name,
        content,
      });
    file("chapters/t1.md", CHAPTER);
    file("chapters/t1-sources.md", "THE PAGES");
  });

  test("is replaced after a check, with the reply beside it", async () => {
    checkFacts();
    const sent = useAnswers({
      chapter_passage: [changed],
      chapter_facts: [NO_PROBLEMS],
    });

    await learnTopic(SESSION, 1, job);

    expect(sent.chapter_passage[0]).toContain("Isn't it 2?");
    expect(sent.chapter_passage[0]).toContain("THE PAGES");
    expect(fileOf(db, "chapters/t1.md")).toBe(
      CHAPTER.replace("Each gets 3.", "Each gets 2.\n\nCount them."),
    );
    expect(JSON.parse(fileOf(db, "chapters/t1-notes.json")!)).toEqual([
      {
        passage: "Each gets 2.",
        mark: "wrong",
        note: "Isn't it 2?",
        reply: "You are right.",
        changed: true,
        turn: 1,
      },
    ]);
    expect(session()).toMatchObject({ step: "chapter", working: false });
  });

  test("that is right stays, and the reply says why", async () => {
    useAnswers({
      chapter_passage: [
        "=== DECISION ===\nkeep\n=== PASSAGE ===\n=== REPLY ===\nThere are three.",
      ],
    });

    await learnTopic(SESSION, 1, job);

    expect(fileOf(db, "chapters/t1.md")).toBe(CHAPTER);
    expect(fileOf(db, "chapters/t1-notes.json")).toContain("There are three.");
  });

  test.each([
    ["changed", "Each gets 2."],
    ["kept", null],
    ["kept and explained", "Each gets 3.\n\nCount them."],
    ["introduced", "Count them.\n\nEach gets 3."],
  ])(
    "that was %s stays as it is when the step runs a second time",
    async (_, replacement) => {
      const store = () =>
        storePassage({ sessionId: SESSION, turn: 1 }, job, {
          replacement,
          reply: "You are right.",
          moves: 0,
        });
      await store();
      const files = structuredClone(db.tables.course_files);
      expect(fileOf(db, "chapters/t1.md")).toBe(
        CHAPTER.replace("Each gets 3.", replacement ?? "Each gets 3."),
      );
      expect(JSON.parse(fileOf(db, "chapters/t1-notes.json")!)).toHaveLength(1);
      // It stopped before it could end the turn.
      session().working = true;

      await store();

      expect(db.tables.course_files).toEqual(files);
      expect(session().working).toBe(false);
    },
  );

  test("that changed meanwhile is no silent success", async () => {
    await expect(
      storePassage(
        { sessionId: SESSION, turn: 1 },
        { ...job, passage: "Not there." },
        { replacement: null, reply: "Yes.", moves: 0 },
      ),
    ).rejects.toThrow("has changed");
    expect(fileOf(db, "chapters/t1.md")).toBe(CHAPTER);
  });

  test("can be marked again in the same words, and is changed again", async () => {
    const reply = "I added a step.";
    const store = (turn: number, added: string) =>
      storePassage({ sessionId: SESSION, turn }, job, {
        replacement: `Each gets 3.\n\n${added}`,
        reply,
        moves: 0,
      });
    await store(1, "Count them.");
    Object.assign(session(), { turn: 2, working: true });

    await store(2, "Halve them.");

    expect(fileOf(db, "chapters/t1.md")).toContain(
      "Each gets 3.\n\nHalve them.\n\nCount them.",
    );
    expect(JSON.parse(fileOf(db, "chapters/t1-notes.json")!)).toHaveLength(2);
  });

  test("that comes back as a drawing which can't be drawn stays, and the Student hears why", async () => {
    const broken =
      "=== DECISION ===\nreplace\n=== PASSAGE ===\n```draw nonsense\nx\n```\n=== REPLY ===\nI drew it anew.";
    useAnswers({ chapter_passage: [broken, broken] });

    await learnTopic(SESSION, 1, job);

    expect(fileOf(db, "chapters/t1.md")).toBe(CHAPTER);
    expect(fileOf(db, "chapters/t1-notes.json")).toBeUndefined();
    expect(session()).toMatchObject({
      working: false,
      failure: "The new drawing did not work. Please try again.",
    });
  });

  test("whose new text is false is written once more, then marked as open", async () => {
    checkFacts();
    const sent = useAnswers({
      chapter_passage: [changed, changed],
      chapter_facts: [found("Count them."), found("Count them.")],
    });

    await learnTopic(SESSION, 1, job);

    expect(sent.chapter_passage[1]).toContain("It is 2.");
    expect(fileOf(db, "chapters/t1.md")).toContain("Count them. [[uncertain]]");
  });
});
