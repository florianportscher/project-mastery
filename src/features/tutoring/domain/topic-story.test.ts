// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { TimedCall } from "@/features/tutoring/domain/moments";
import { PREPARATION_TASKS } from "@/features/tutoring/domain/preparation-calls";
import {
  CONVERSATION_TASKS,
  tutoringStory,
} from "@/features/tutoring/domain/session-story";
import {
  TOPIC_TASKS,
  topicStory,
} from "@/features/tutoring/domain/topic-story";
import {
  beginTopic,
  createTutoringDb,
  seedPlan,
  seedPrepared,
  SESSION,
  useAnswers,
} from "@/features/tutoring/workflows/tutoring-testing";
import { AI_TASKS } from "@/lib/ai/models";
import { recordedCall } from "@/lib/ai/recorded-call";
import { silenceLogs } from "@/lib/log-testing";
import { diagramText, waitText, type RunStory } from "@/lib/run-story";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));
let db = createTutoringDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));
const { learnTopic } =
  await import("@/features/tutoring/workflows/learn-topic");
const { tutorTurn } = await import("@/features/tutoring/workflows/tutor-turn");
const { answerQuestion } =
  await import("@/features/tutoring/workflows/answer-question");

const at = (seconds: number) =>
  new Date(Date.UTC(2026, 11, 31) + seconds * 1000).toISOString();
const call = (
  id: string,
  task: string,
  [from, to]: [number, number | null],
  answer: string | null = "It says so.",
  tools: string[] = [],
): TimedCall => ({
  id,
  task,
  sent: "THE TOPIC\nMean\n\nTHE STUDENT\nNew to it",
  answer,
  tools,
  startedAt: at(from),
  finishedAt: to === null ? null : at(to),
  opening: id,
});
const event = (type: string, seconds: number, data: object = {}) => ({
  type,
  data,
  at: at(seconds),
});
const stepsOf = ({ steps }: RunStory) => steps.map(({ id }) => id);
const step = (story: RunStory, id: string) =>
  story.steps.find((each) => each.id === id)!;
/** Every arrow has two ends, and no two boxes share a place. */
const expectWhole = ({ steps, places, flows }: RunStory) => {
  const boxes = [...steps, ...places];
  const ids = boxes.map(({ id }) => id);
  for (const { from, to } of flows) {
    expect(ids).toEqual(expect.arrayContaining([from, to]));
  }
  expect(new Set(boxes.map((box) => box.at.join())).size).toBe(boxes.length);
};

test("every AI task has its place in a story", () => {
  const placed = new Set<string>([
    // Told by parse-story.ts and preparation-story.ts.
    "ingest",
    ...PREPARATION_TASKS,
    ...Object.values(CONVERSATION_TASKS),
    ...TOPIC_TASKS,
  ]);
  expect(AI_TASKS.filter((task) => !placed.has(task))).toEqual([]);
});

/** A topic from its first task to a new one, with a chapter between. */
const events = [
  event("topic_opened", 0, { with: "try" }),
  event("task_given", 10),
  event("task_answered", 110, { kind: "try" }),
  event("answer_checked", 115, { kind: "try", verdict: "wrong" }),
  event("chapter_written", 140, { words: 400, uncertain: 1 }),
  event("explanation_begun", 440),
  event("task_answered", 500, { kind: "explain" }),
  event("answer_checked", 505, { kind: "explain", verdict: "correct" }),
  event("task_given", 512),
  event("task_answered", 600, { kind: "practise" }),
  event("answer_checked", 604, {
    kind: "practise",
    verdict: "correct",
    helped: false,
  }),
];
const calls = [
  call("c1", "try_task", [1, 4], "=== TASK ===\nAdd.\n=== SOURCE ===\nScript"),
  call("c2", "solve", [5, 9], "=== FLAW ===\nnone\n=== RESULT ===\n4"),
  // It worked ahead while the Student was still solving the task.
  call("c3", "chapter_sources", [12, 30], null, ["open"]),
  call("c4", "chapter_sources", [31, 40], "=== USE ===\nD1.1 | core | it"),
  call("c5", "check_answer", [111, 114], "=== VERDICT ===\nverdict: wrong"),
  // An earlier version of the app had this step; the app of now doesn't know
  // the one after it.
  call("c6", "chapter_case", [116, 120]),
  call("c7", "chapter_sketch", [121, 124]),
  call("c8", "chapter_write", [125, 135], "=== CHAPTER ===\n# Mean"),
  call("c9", "check_explanation", [501, 504], "=== VERDICT ===\nverdict: gap"),
  call("d1", "next_task", [506, 508], "=== TASK ===\nAdd.\n=== SOURCE ===\n-"),
  call("d2", "solve", [509, 511], "=== FLAW ===\nIt lacks a number."),
  call("d3", "check_answer", [601, 603], "=== VERDICT ===\nverdict: correct"),
];

describe("a topic", () => {
  test("is told from the first task to the last, with what came out", () => {
    const story = topicStory(events, calls);
    expect(stepsOf(story)).toEqual([
      "first-try_task",
      "first-solve",
      "first-chapter_sources",
      "first-answer",
      "first-check_answer",
      "chapter-chapter_case",
      "chapter-chapter_sketch",
      "chapter-chapter_write",
      "chapter-save",
      "chapter-read",
      "explain-explain",
      "explain-check_explanation",
      "new-next_task",
      "new-solve",
      "new-answer",
      "new-check_answer",
    ]);
    expect(step(story, "first-try_task")).toMatchObject({
      part: "The first task",
      gave: "a task from Script",
      calls: [{ about: "sent: the topic · the student" }],
    });
    expect(step(story, "first-solve").gave).toBe("a solution");
    expect(step(story, "first-answer").gave).toContain("after 1 min 40 s");
    expect(step(story, "first-chapter_sources").gave).toBe(
      "1 pick from the materials",
    );
    expect(step(story, "chapter-chapter_case").title).toContain("case");
    expect(step(story, "chapter-chapter_sketch")).toMatchObject({
      title: "Chapter sketch",
      calls: [{ id: "c7" }],
    });
    expect(step(story, "chapter-save").gave).toBe(
      "400 words, 1 passage marked as in doubt",
    );
    expect(step(story, "chapter-read").gave).toBe("went on after 5 min");
    expect(step(story, "new-solve").gave).toBe("a flaw in the task");
    expect(story.places.at(-1)!.title).toContain("Topic finished");
    expectWhole(story);
    expect(diagramText(story)).toContain("the student");
  });

  test("says how long the Student waited, and for what", () => {
    const story = topicStory(events, calls);
    expect(waitText(story.moments!)).toBe(
      "The student waited 56.0 s of 10 min 4 s",
    );
    expect(story.moments).toHaveLength(5);
    expect(story.moments![0]).toMatchObject({
      after: null,
      wait: {
        seconds: 10,
        parts: [
          { step: "first-try_task", seconds: 4 },
          { step: "first-solve", seconds: 6 },
        ],
        got: [{ what: "the task", after: 10 }],
      },
    });
    expect(story.moments![1]).toMatchObject({
      did: "Answered the first task",
      after: 100,
      meanwhile: ["Choose the passages for the chapter"],
      wait: {
        seconds: 30,
        ended: true,
        got: [
          { what: "the feedback", after: 5 },
          { what: "the chapter", after: 30 },
        ],
      },
    });
    // All of a wait is told, and nothing of it twice.
    for (const { wait } of story.moments!) {
      const told = wait?.parts.reduce((sum, { seconds }) => sum + seconds, 0);
      if (wait) expect(told).toBeCloseTo(wait.seconds);
    }
    expect(step(story, "first-chapter_sources").waited).toBe(0);
    expect(story.moments![2]).toMatchObject({ after: 300, wait: null });
  });

  test("that has only begun, broke off or lost its contents is told too", () => {
    const opened = [event("topic_opened", 0)];
    const begun = topicStory(opened, [call("a", "try_task", [1, null], null)]);
    expect(stepsOf(begun)).toEqual(["first-try_task", "first-answer"]);
    expect(begun.moments![0]!.wait).toMatchObject({ ended: false });
    expect(step(begun, "first-try_task").gave).toBe("not finished");
    expect(topicStory(opened, []).moments![0]!.wait).toBeNull();

    const lost = topicStory(events, [
      { ...call("a", "chapter_write", [116, 135], null), sent: "" },
    ]);
    expect(step(lost, "chapter-chapter_write").calls[0]).toMatchObject({
      about: "no longer in the record",
    });
    expectWhole(lost);
    expectWhole(topicStory([], []));
  });

  const flowsTo = ({ flows }: RunStory, id: string) =>
    flows.filter(({ to }) => to === id).map(({ from, what }) => [from, what]);
  /** A first task that takes 30 s, and the chapter after a wrong answer. */
  const turns = [
    event("topic_opened", 0, { with: "try" }),
    event("task_given", 30),
    event("task_answered", 100, { kind: "try" }),
    event("answer_checked", 110, { kind: "try", verdict: "wrong" }),
    event("chapter_written", 160, { words: 400 }),
  ];
  const others = [
    call("t", "try_task", [1, 12]),
    call("s", "solve", [13, 29]),
    call("k", "check_answer", [101, 109]),
    call("p", "chapter_plan", [130, 140]),
    call("w", "chapter_write", [141, 159]),
  ];

  test("shows a choice made ahead beside the first task, with no waiting", () => {
    const story = topicStory(turns, [
      ...others,
      call("a", "chapter_sources", [1, 20], null, ["open"]),
      { ...call("a2", "chapter_sources", [21, 40]), opening: "a" },
    ]);
    const ahead = step(story, "first-chapter_sources");
    expect(ahead).toMatchObject({
      waited: 0,
      calls: [{ id: "a" }, { id: "a2" }],
    });
    expect(ahead.does).toContain("ahead");
    expect(story.moments![0]!.wait).toMatchObject({
      parts: [
        { step: "first-try_task", seconds: 12 },
        { step: "first-solve", seconds: 18 },
      ],
      beside: ["Choose the passages for the chapter"],
    });
    expect(flowsTo(story, ahead.id)).toEqual([["course", "at the same time"]]);
    expect(flowsTo(story, "chapter-chapter_plan")).toEqual([
      ["first-check_answer", "the verdict and the mistake"],
      [ahead.id, "the chosen passages"],
    ]);
    // Between the two ends of that arrow nothing may stand.
    const { at: end } = step(story, "chapter-chapter_plan");
    expect(end[1]).toBe(ahead.at[1]);
    const between = [...story.steps, ...story.places].filter(
      ({ at: [column, row] }) =>
        row === end[1] && column > ahead.at[0] && column < end[0],
    );
    expect(between).toEqual([]);
    expectWhole(story);
  });

  test("shows the chapter's own choice after the verdict, as in old runs", () => {
    const own = call("o", "chapter_sources", [111, 129]);
    const old = topicStory(turns, [...others, own]);
    expect(stepsOf(old)).not.toContain("first-chapter_sources");
    expect(step(old, "chapter-chapter_sources")).toMatchObject({ waited: 20 });
    expect(flowsTo(old, "chapter-chapter_sources")).toEqual([
      ["first-check_answer", "the verdict and the mistake"],
    ]);

    // The one ahead was of no use: both are told, and only one was waited for.
    const both = topicStory(turns, [
      ...others,
      own,
      call("a", "chapter_sources", [1, 120], null),
      // Its second try began before there was a verdict.
      call("b", "chapter_sources", [102, 125], null),
    ]);
    expect(step(both, "first-chapter_sources").calls).toHaveLength(2);
    expect(step(both, "chapter-chapter_sources")).toMatchObject({
      waited: 20,
      calls: [{ id: "o" }],
    });
    expect(flowsTo(both, "chapter-chapter_plan")).toEqual([
      ["chapter-chapter_sources", "the chosen passages"],
    ]);
    expectWhole(both);
  });

  test("a skipped first task leads to the chapter without a verdict", () => {
    const story = topicStory(
      [
        event("topic_opened", 0, { with: "try" }),
        event("task_given", 30),
        event("try_skipped", 100),
        event("chapter_written", 160),
      ],
      [
        ...others.filter(({ id }) => id !== "k"),
        call("a", "chapter_sources", [1, 40]),
      ],
    );
    expect(flowsTo(story, "chapter-chapter_plan")).toEqual([
      ["first-answer", "they skipped the task"],
      ["first-chapter_sources", "the chosen passages"],
    ]);
    expectWhole(story);
  });

  test("tells old runs what their steps did then, not what they do now", () => {
    const plan = (calls: TimedCall[]) =>
      step(topicStory(turns, calls), "chapter-chapter_plan").gets;
    const old = [...others, call("c", "chapter_case", [111, 120])];
    expect(plan(old)).toContain("The case");
  });

  test("a stretch in which nothing ran is a pause, not work", () => {
    const day = 24 * 3600;
    const story = topicStory(
      [turns[2]!, event("chapter_written", day + 30)],
      [
        call("k", "check_answer", [101, 109]),
        // Its process died.
        call("p", "chapter_plan", [110, null], null),
        call("p2", "chapter_plan", [day, day + 10]),
        call("w", "chapter_write", [day + 11, day + 29]),
      ],
    );
    expect(story.moments![0]!.wait!.parts).toEqual([
      { step: "first-check_answer", title: "Check the answer", seconds: 9 },
      { step: "chapter-chapter_plan", title: "Plan the chapter", seconds: 11 },
      {
        step: null,
        title: expect.stringContaining("Pause"),
        seconds: day - 110,
      },
      {
        step: "chapter-chapter_write",
        title: "Write the chapter",
        seconds: 20,
      },
    ]);
  });

  test("names nothing openly that a page or a model could have put there", () => {
    const { steps } = topicStory(turns, [
      {
        ...call(
          "k",
          "check_answer",
          [101, 109],
          "=== VERDICT ===\nverdict: wrong, because the rank is two",
        ),
        sent: "PAGES\n[p. 1]\n\nSHOW THAT THE RANK IS TWO\nIt is.",
      },
      call("t", "try_task", [1, 12], null, ["open"]),
    ]);
    expect(steps.find(({ id }) => id === "first-check_answer")).toMatchObject({
      gave: "wrong",
      calls: [{ about: "sent: pages" }],
    });
    // It got as far as a tool, and the record says no more.
    expect(steps[0]!.gave).toBe("asked for open");
  });

  test("keeps the checks of a marked passage apart from the chapter's", () => {
    const story = topicStory(
      [
        event("chapter_written", 10),
        event("passage_marked", 50, { mark: "unclear" }),
        event("passage_answered", 60),
      ],
      [
        call("a", "chapter_facts", [1, 9]),
        call("b", "chapter_passage", [51, 55], "=== DECISION ===\nkeep"),
        call("c", "chapter_facts", [56, 59]),
      ],
    );
    expect(stepsOf(story)).toEqual([
      "chapter-chapter_facts",
      "chapter-save",
      "chapter-read",
      "passage-mark",
      "passage-chapter_passage",
      "passage-chapter_facts",
    ]);
    expect(step(story, "passage-chapter_passage").gave).toBe("it stays");
    expect(step(story, "passage-mark").gave).toContain("as unclear");
  });
});

describe("the record of a real run", () => {
  beforeEach(() => {
    db = createTutoringDb();
    seedPrepared(db);
    seedPlan(db, []);
    silenceLogs("error", "warn");
  });
  const storyOf = (kind: string) =>
    tutoringStory(
      kind,
      db.tables.events.map((row) => ({
        type: String(row.type),
        data: row.data,
        at: String(row.created_at),
      })),
      db.tables.ai_usage.map((row) => ({
        ...recordedCall(
          { id: String(row.id), task: String(row.task), failure: null },
          db.tables.ai_call_contents.find(
            ({ call_id }) => call_id === row.id,
          ) as Parameters<typeof recordedCall>[1],
        ),
        startedAt: String(row.created_at),
        finishedAt: String(row.finished_at),
        opening: String(row.id),
      })),
    )!;

  test("a chapter leaves no call without a step that explains it", async () => {
    beginTopic(db, "chapter");
    const answers = {
      chapter_sources: ["=== USE ===\nD1.1 | core | it"],
      chapter_case: ["=== CASE ===\ntold: apples"],
      chapter_plan: ["=== PARTS ===\npart: How many?"],
      chapter_write: ["=== CHAPTER ===\n# Mean\n\nAna has 2 apples."],
      chapter_reader: ["=== PROBLEMS ===\nnone"],
      chapter_facts: ["=== PROBLEMS ===\nnone"],
    };
    useAnswers(answers);
    await learnTopic(SESSION, 1, { kind: "chapter" });
    const { steps } = storyOf("topic");
    expect(db.tables.ai_usage.length).toBeGreaterThan(0);
    expect(steps.flatMap((each) => each.calls)).toHaveLength(
      db.tables.ai_usage.length,
    );
    expect(steps.filter(({ does }) => /can't explain/.test(does))).toEqual([]);
    expect(steps.at(-1)!.id).toBe("chapter-read");
  });

  test.each([
    [
      "session",
      tutorTurn,
      {
        kind: "briefing",
        messages: [{ role: "user", content: "The course." }],
      },
    ],
    [
      "question",
      answerQuestion,
      { kind: "question", topic: "t1", messages: [] },
    ],
  ] as const)("a %s tells every reply", async (kind, run, session) => {
    db.tables.sessions.push({
      id: SESSION,
      owner: db.tables.course_files[0]!.owner,
      course_id: db.tables.course_files[0]!.course_id,
      turn: 1,
      working: true,
      heartbeat_at: new Date().toISOString(),
      chat: [{ from: "student", text: "Why?" }],
      ...session,
    });
    useAnswers({ briefing: ["When?"], answer_question: ["Because."] });
    await run(SESSION, 1);
    const story = storyOf(kind);
    expect(step(story, "reply")).toMatchObject({
      gave: "1 word",
      calls: [{ id: db.tables.ai_usage[0]!.id }],
    });
    expectWhole(story);
  });
});

test("a planning tells its messages, its waits and the saved plan", () => {
  const story = tutoringStory(
    "session",
    [
      event("briefing_opened", 0),
      event("tutor_replied", 5),
      event("message_sent", 60, { text: "Soon" }),
      event("plan_saved", 64),
      event("tutor_replied", 68),
      event("plan_confirmed", 80),
    ],
    [
      call("a", "briefing", [1, 4]),
      call("b", "briefing", [61, 63], null, ["plan"]),
      call("c", "briefing", [65, 67], "Saved it."),
    ],
  )!;
  expect(story.steps.map(({ gave }) => gave)).toEqual([
    "1 message",
    "3 words, then 2 words",
    "saved 1 time",
    "confirmed",
  ]);
  expect(story.moments!.map(({ did, wait }) => [did, wait?.seconds])).toEqual([
    ["Began to plan the course", 5],
    ["Wrote to the tutor", 8],
    ["Confirmed the plan", undefined],
  ]);
});

test("a kind of run that isn't the tutor's has no such story", () => {
  expect(tutoringStory("parse", [], [])).toBeNull();
});
