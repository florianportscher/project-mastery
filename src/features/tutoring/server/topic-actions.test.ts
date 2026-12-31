// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import {
  courseMap,
  COURSE,
  createTutoringDb,
  EXAM,
  SCRIPT,
  seedPrepared,
  STUDENT,
} from "@/features/tutoring/workflows/tutoring-testing";
import { silenceLogs } from "@/lib/log-testing";

let signedIn: string | null = STUDENT;
let db = createTutoringDb({ owner: STUDENT });
const startWorkflow = vi.fn<(...args: unknown[]) => Promise<unknown>>();

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/user", () => ({
  getUser: async () => (signedIn ? { id: signedIn, email: undefined } : null),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));
vi.mock("workflow/api", () => ({ start: startWorkflow }));

const {
  answerTask,
  askTutor,
  beginExplaining,
  giveUpTask,
  leaveTopic,
  markMaterialSeen,
  markPassage,
  noteChapterOpened,
  readAgain,
  requestChapter,
  requestTask,
  retryQuestion,
  retryTopic,
  startTopic,
} = await import("./actions");
const { getStudyState } = await import("./study");
const { getTopicState } = await import("./topic");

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
const file = (name: string, content: string) =>
  db.tables.course_files.push({
    course_id: COURSE,
    owner: STUDENT,
    name,
    content,
  });
const plan = {
  examDate: null,
  hoursPerWeek: null,
  goal: "",
  background: "",
  wishes: "",
  briefly: [],
  leftOut: [] as string[],
  known: [],
  keptParts: ["P2"],
  keptSince: "2026-01-01T00:00:00Z" as string | null,
  confirmed: true,
};
const savePlan = (over: object = {}) => {
  db.tables.course_files = db.tables.course_files.filter(
    ({ name }) => name !== "plan.json",
  );
  file("plan.json", JSON.stringify({ ...plan, ...over }));
};
const giveTask = (over: object = {}) =>
  db.tables.tasks.push({
    id: TASK,
    owner: STUDENT,
    course_id: COURSE,
    topic: "t1",
    kind: "try",
    text: "Compute it.",
    source: null,
    material_ids: [] as string[],
    figures: [],
    solution: "SECRET",
    answer: null,
    answered_at: null,
    verdict: null,
    feedback: null,
    earlier: [],
    helped: false,
    given_up_at: null,
    created_at: new Date().toISOString(),
    ...over,
  });

beforeEach(() => {
  signedIn = STUDENT;
  db = createTutoringDb({ owner: STUDENT });
  seedPrepared(db);
  savePlan();
  startWorkflow.mockReset().mockResolvedValue({});
  silenceLogs("error");
});

test("nothing works signed out or for another Student's Course", async () => {
  const calls = () =>
    Promise.all([
      startTopic({ ...input, with: "try" }),
      answerTask({ ...input, taskId: TASK, answer: "2" }),
      requestChapter(input),
      markPassage({ ...input, passage: "x", mark: "wrong", note: "" }),
      askTutor({ ...input, text: "Why?" }),
      retryQuestion(input),
      retryTopic(input),
      beginExplaining(input),
      requestTask(input),
      giveUpTask({ ...input, taskId: TASK }),
    ]);
  signedIn = null;
  for (const result of await calls()) expect(result.ok).toBe(false);
  for (const act of [readAgain, leaveTopic, noteChapterOpened]) {
    expect((await act(input)).ok).toBe(false);
  }
  signedIn = STUDENT;
  for (const rows of Object.values(db.tables)) {
    for (const row of rows) row.owner = "someone else";
  }
  for (const result of await calls()) expect(result.ok).toBe(false);
  expect(await getTopicState(COURSE, "t1")).toBeNull();
  expect(startWorkflow).not.toHaveBeenCalled();
});

test("a topic begins once, whatever is pressed twice", async () => {
  await Promise.all([
    startTopic({ ...input, with: "try" }),
    startTopic({ ...input, with: "chapter" }),
  ]);

  expect(jobs()).toEqual(["task"]);
  expect(await getTopicState(COURSE, "t1")).toMatchObject({
    step: "try",
    working: true,
    tasks: [],
    chapter: null,
  });
  expect(events()).toEqual(["topic_opened"]);
});

test("a topic waits for a confirmed plan", async () => {
  savePlan({ confirmed: false });
  expect(await startTopic({ ...input, with: "try" })).toMatchObject({
    message: "Confirm your plan first.",
  });
  expect(startWorkflow).not.toHaveBeenCalled();
});

test("an answer is checked once and cannot be changed", async () => {
  await startTopic({ ...input, with: "try" });
  rest();
  giveTask();
  const answer = (text: string) =>
    answerTask({ ...input, taskId: TASK, answer: text });

  await Promise.all([answer("2"), answer("3")]);

  expect(jobs()).toEqual(["task", "answer"]);
  expect(db.tables.tasks[0]).toMatchObject({ answer: "2" });
  rest();
  expect((await answer("4")).ok).toBe(false);
  expect(db.tables.tasks[0]).toMatchObject({ answer: "2" });
});

test("an answer that loses the turn to the chapter is refused, not swallowed", async () => {
  await startTopic({ ...input, with: "try" });
  rest();
  giveTask();

  const [skipped, answered] = await Promise.all([
    requestChapter(input),
    answerTask({ ...input, taskId: TASK, answer: "2" }),
  ]);

  // Whichever came first, an answer is stored only when it is also checked.
  expect([skipped.ok, answered.ok]).toContain(true);
  expect(db.tables.tasks[0]!.answer !== null).toBe(jobs().includes("answer"));
  expect(answered.ok).toBe(jobs().includes("answer"));
});

test("an answer that was stored but never checked can be sent on", async () => {
  await startTopic({ ...input, with: "try" });
  rest();
  giveTask();
  expect(await getTopicState(COURSE, "t1")).toMatchObject({ failure: null });

  // The server died between the answer and the start of its check.
  Object.assign(db.tables.tasks[0]!, { answer: "2" });
  expect(await getTopicState(COURSE, "t1")).toMatchObject({
    working: false,
    failure: "Your tutor stopped working. Try again.",
  });
  await retryTopic(input);
  expect(jobs()).toEqual(["task", "answer"]);
});

test("a task from an exam that is kept for the end by now is withheld", async () => {
  savePlan({ keptParts: [], keptSince: null });
  await startTopic({ ...input, with: "try" });
  rest();
  giveTask();
  Object.assign(db.tables.tasks[0]!, { material_ids: [EXAM] });
  expect((await getTopicState(COURSE, "t1"))?.tasks).toHaveLength(1);

  savePlan({ keptSince: new Date(Date.now() + 1_000).toISOString() });

  expect(await getTopicState(COURSE, "t1")).toMatchObject({
    tasks: [],
    failure: expect.stringContaining("keep for the end"),
  });
  const late = await answerTask({ ...input, taskId: TASK, answer: "2" });
  expect(late.ok).toBe(false);
  await retryTopic(input);
  expect(jobs()).toEqual(["task", "task"]);
});

test("the page holds the pictures of the figures that stand under the task", async () => {
  await startTopic({ ...input, with: "try" });
  rest();
  giveTask();
  Object.assign(db.tables.tasks[0]!, {
    material_ids: [SCRIPT],
    figures: [{ materialId: SCRIPT, document: "Script", page: 2 }],
  });
  const picture = {
    description: "A graph",
    box: { left: 1, top: 2, right: 3, bottom: 4 },
  };
  db.tables.material_pages.push(
    {
      owner: STUDENT,
      material_id: SCRIPT,
      page_number: 2,
      pictures: [picture],
    },
    { owner: STUDENT, material_id: SCRIPT, page_number: 3, pictures: [] },
  );

  expect((await getTopicState(COURSE, "t1"))?.tasks[0]?.figures).toEqual([
    {
      materialId: SCRIPT,
      document: "Script",
      page: 2,
      pictures: [picture],
    },
  ]);
});

test("the page never holds the solution", async () => {
  await startTopic({ ...input, with: "try" });
  rest();
  giveTask();

  expect(JSON.stringify(await getTopicState(COURSE, "t1"))).not.toContain(
    "SECRET",
  );
});

test("a task can be skipped for the chapter, a solved topic stays solved", async () => {
  await startTopic({ ...input, with: "try" });
  rest();
  await requestChapter(input);
  expect(session()).toMatchObject({ step: "chapter", turn: 2, working: true });

  rest({ step: "solved" });
  await requestChapter(input);
  expect(session()).toMatchObject({ step: "solved", turn: 3 });
  expect(events()).toEqual([
    "topic_opened",
    "try_skipped",
    "chapter_requested",
  ]);

  rest();
  file("chapters/t1.md", "# Mean");
  expect((await requestChapter(input)).ok).toBe(false);
});

test("while the tutor works nothing else starts, until it counts as dead", async () => {
  await startTopic({ ...input, with: "chapter" });
  expect(await retryTopic(input)).toMatchObject({
    message: "Your tutor is still working on this topic.",
  });

  session().heartbeat_at = "2026-01-01T00:00:00.000Z";
  expect(await getTopicState(COURSE, "t1")).toMatchObject({
    working: false,
    failure: "Your tutor stopped working. Try again.",
  });
  await retryTopic(input);
  expect(jobs()).toEqual(["chapter", "chapter"]);
});

test("trying again does what failed", async () => {
  await startTopic({ ...input, with: "try" });
  rest({ failure: "No." });
  await retryTopic(input);
  rest();
  giveTask();
  Object.assign(db.tables.tasks[0]!, { answer: "2" });
  await retryTopic(input);
  expect(jobs()).toEqual(["task", "task", "answer"]);
});

test("work that cannot start says so", async () => {
  startWorkflow.mockRejectedValue(new Error("down"));
  await startTopic({ ...input, with: "try" });
  expect(await getTopicState(COURSE, "t1")).toMatchObject({
    working: false,
    failure: "Your tutor stopped working. Try again.",
  });
});

test("only a passage that is still there can be marked", async () => {
  await startTopic({ ...input, with: "chapter" });
  rest();
  file("chapters/t1.md", "# Mean\n\nIt is 3.");
  const mark = (passage: string) =>
    markPassage({ ...input, passage, mark: "wrong", note: " Why? " });

  expect((await mark("It was 3.")).ok).toBe(false);
  expect((await mark("It is 3.")).ok).toBe(true);
  expect(startWorkflow.mock.lastCall![1]).toEqual([
    session().id,
    2,
    { kind: "passage", passage: "It is 3.", mark: "wrong", note: "Why?" },
  ]);
});

test("a chapter shows its figures and links only to Materials that are open", async () => {
  await startTopic({ ...input, with: "chapter" });
  rest();
  file("chapters/t1.md", "[[show: Script p. 1]]\n\n[[show: Exam 2025 p. 1]]");
  const pictures = [
    {
      description: "A plot",
      box: { left: 0, top: 0, right: 500, bottom: 500 },
    },
  ];
  db.tables.material_pages.push({
    owner: STUDENT,
    material_id: db.tables.materials[0]!.id,
    page_number: 1,
    pictures,
  });

  const state = await getTopicState(COURSE, "t1");

  expect(state?.chapter?.figures).toEqual([
    expect.objectContaining({ document: "Script", page: 1, pictures }),
  ]);
  expect(state?.documents.map(({ name }) => name)).toEqual(["Script"]);
});

test("a chapter shows nothing of a kept exam that is part of an open file", async () => {
  await startTopic({ ...input, with: "chapter" });
  rest();
  file("chapters/t1.md", "[[show: Script p. 1]]\n\n[[show: Script p. 40]]");
  const [lecture, exam] = courseMap.parts;
  const place = { document: "D1", from: 9, to: 9, pageFrom: 40, pageTo: 41 };
  db.tables.course_files.find(({ name }) => name === "map.json")!.content =
    JSON.stringify({ ...courseMap, parts: [lecture, { ...exam, place }] });

  const state = await getTopicState(COURSE, "t1");

  expect(state?.chapter?.figures.map(({ page }) => page)).toEqual([1]);
  expect(state?.documents).toEqual([
    expect.objectContaining({
      name: "Script",
      closedPages: [{ pageFrom: 40, pageTo: 41 }],
    }),
  ]);
});

test("the next topic is the one begun, then the first that is open", async () => {
  const next = async () => (await getStudyState(COURSE)).nextTopicId;

  expect(await next()).toBe("t1");
  await startTopic({ ...input, topicId: "t2", with: "chapter" });
  expect(await next()).toBe("t2");
  rest();
  await leaveTopic({ ...input, topicId: "t2" });
  expect(await next()).toBe("t1");
  expect((await getTopicState(COURSE, "t1"))?.next).toBeNull();
  savePlan({ leftOut: ["t1"] });
  expect(await next()).toBeNull();
  savePlan({ confirmed: false });
  expect(await next()).toBeNull();
});

test("new pages are shown until the Student has seen them", async () => {
  await startTopic({ ...input, with: "chapter" });
  rest({ step: "read", materials_seen_at: "2027-01-02T00:00:00Z" });
  const store = db.tables.course_files.find(({ name }) => name === "map.json")!;
  const map = structuredClone(courseMap);
  map.topics[0]!.places.push(
    // One it was there with, one from before the Student looked, and a new one.
    ...["2027-01-01T00:00:00Z", "2027-01-03T00:00:00Z"].map((added, index) => ({
      document: "D1",
      from: 5 + index,
      to: 5 + index,
      pageFrom: 40 + index,
      pageTo: 40 + index,
      added,
    })),
  );
  store.content = JSON.stringify(map);
  const isNew = async () =>
    (await getStudyState(COURSE)).sections[0]!.topics.map(
      ({ hasNewMaterial }) => hasNewMaterial,
    );
  expect(await isNew()).toEqual([true, false]);
  expect((await getTopicState(COURSE, "t1"))!.newPages).toEqual([
    { materialId: SCRIPT, name: "Script", page: 41, pages: "p. 41" },
  ]);
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2027-01-04") });
  expect(await markMaterialSeen(input)).toMatchObject({ ok: true });
  vi.useRealTimers();
  expect(await isNew()).toEqual([false, false]);
  expect(events()).toContain("new_material_seen");
});

test("a topic whose pages are gone keeps what was done, and teaches nothing new", async () => {
  await startTopic({ ...input, with: "try" });
  rest({ failure: "It stopped." });
  startWorkflow.mockClear();
  const store = db.tables.course_files.find(({ name }) => name === "map.json")!;
  store.content = JSON.stringify({
    ...courseMap,
    topics: courseMap.topics.map((topic) => ({ ...topic, places: [] })),
  });
  expect(await getTopicState(COURSE, "t1")).toMatchObject({ isGone: true });
  for (const action of [requestChapter, retryTopic]) {
    expect(await action(input)).toMatchObject({
      ok: false,
      message: expect.stringContaining("nothing to teach it from"),
    });
  }
  expect(startWorkflow).not.toHaveBeenCalled();
  expect((await getStudyState(COURSE)).nextTopicId).toBeNull();
});

const conversation = () =>
  db.tables.sessions.find(({ kind }) => kind === "question")!;

test("a question opens one conversation and leaves the topic unbegun", async () => {
  expect(await askTutor({ ...input, text: " Why? " })).toMatchObject({
    ok: true,
  });
  expect(conversation()).toMatchObject({
    topic: "t1",
    working: true,
    chat: [{ from: "student", text: "Why?" }],
  });
  expect(startWorkflow).toHaveBeenCalledExactlyOnceWith(expect.any(Function), [
    conversation().id,
    1,
  ]);
  expect(await askTutor({ ...input, text: "And?" })).toMatchObject({
    ok: false,
    message: "Your tutor is still replying.",
  });
  expect(await getTopicState(COURSE, "t1")).toMatchObject({
    step: null,
    questions: { working: true },
  });
});

test("a question goes on beside the work on the topic", async () => {
  await startTopic({ ...input, with: "chapter" });
  expect(await askTutor({ ...input, text: "Why?" })).toMatchObject({
    ok: true,
  });
  expect(db.tables.sessions).toHaveLength(2);
});

test("only a question asked while the task is open counts as help", async () => {
  giveTask();
  const task = db.tables.tasks[0]!;
  Object.assign(task, { answer: "2", helped: false });
  await askTutor({ ...input, text: "Why?" });
  expect(task.helped).toBe(false);
  Object.assign(task, { answer: null });
  Object.assign(conversation(), { working: false });
  await askTutor({ ...input, text: "How?" });
  expect(task.helped).toBe(true);
  expect(conversation().turn).toBe(2);
});

test("a failed reply is asked for again without the question twice", async () => {
  startWorkflow.mockRejectedValueOnce(new Error("down"));
  await askTutor({ ...input, text: "Why?" });
  expect(conversation()).toMatchObject({
    working: false,
    chat: [{ from: "student" }, { from: "app" }],
  });
  await retryQuestion(input);
  expect(conversation()).toMatchObject({
    working: true,
    turn: 2,
    chat: [{ from: "student", text: "Why?" }],
  });
});

test("after a task solved with help the chapter can be read", async () => {
  await startTopic({ ...input, with: "try" });
  rest({ step: "helped" });
  await requestChapter(input);
  expect(session().step).toBe("chapter");
  expect((await getStudyState(COURSE)).nextTopicId).toBe("t1");
  rest({ step: "helped" });
  expect((await getStudyState(COURSE)).nextTopicId).toBe("t2");
});

test("a topic whose pages are gone is not begun", async () => {
  db.tables.course_files = [];
  seedPrepared(db, {
    ...courseMap,
    topics: courseMap.topics.map((topic) => ({ ...topic, places: [] })),
  });
  savePlan();
  expect(await startTopic({ ...input, with: "try" })).toMatchObject({
    ok: false,
  });
  expect(db.tables.sessions).toHaveLength(0);
});
