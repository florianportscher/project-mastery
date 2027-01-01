// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import {
  answersModel,
  changeFile,
  COURSE,
  courseMap,
  createTutoringDb,
  fileOf,
  seedPlan,
  seedPrepared,
  SESSION,
  STUDENT,
} from "@/features/tutoring/workflows/tutoring-testing";
import { useMockModels } from "@/lib/ai/testing";
import { silenceLogs } from "@/lib/log-testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));
let db = createTutoringDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));

const { tutorTurn } = await import("./tutor-turn");

const session = () => db.tables.sessions[0]!;
const useAnswers = (list: Parameters<typeof answersModel>[0]) => {
  const { model, prompts } = answersModel(list);
  useMockModels({ briefing: model });
  return prompts;
};
const plan = (over: object = {}) => ({
  tool: "plan",
  input: {
    new_in_exam: [],
    exam_date: "2027-03-01",
    hours_per_week: 6,
    goal: "Pass",
    background: "",
    wishes: "",
    briefly: ["t2"],
    leave_out: [],
    known: [],
    keep_for_end: ["P2"],
    not_relevant: [],
    exercise_groups: [],
    ...over,
  },
});

beforeEach(() => {
  db = createTutoringDb();
  seedPrepared(db);
  db.tables.sessions.push({
    id: SESSION,
    owner: STUDENT,
    course_id: COURSE,
    kind: "briefing",
    turn: 1,
    working: true,
    heartbeat_at: new Date().toISOString(),
    messages: [{ role: "user", content: "The course." }],
    chat: [],
  });
  silenceLogs("error", "warn");
});

test("the tutor's question reaches the Student and stays in the conversation", async () => {
  useAnswers(["When is your exam?"]);
  await tutorTurn(SESSION, 1);
  expect(session()).toMatchObject({
    working: false,
    chat: [{ from: "tutor", text: "When is your exam?" }],
  });
  expect(session().messages).toEqual([
    { role: "user", content: "The course." },
    expect.objectContaining({ role: "assistant" }),
  ]);
  expect(db.tables.ai_usage).toEqual([
    expect.objectContaining({
      task: "briefing",
      run_kind: "session",
      run_id: SESSION,
    }),
  ]);
  expect(db.tables.ai_usage[0]!.failure).toBeUndefined();
});

test("a plan is saved unconfirmed with what the Student keeps, and summed up", async () => {
  const prompts = useAnswers([plan(), "Here is your plan."]);
  await tutorTurn(SESSION, 1);
  expect(JSON.parse(fileOf(db, "plan.json")!)).toEqual({
    examDate: "2027-03-01",
    hoursPerWeek: 6,
    goal: "Pass",
    background: "",
    wishes: "",
    briefly: ["t2"],
    leftOut: [],
    known: [],
    keptParts: ["P2"],
    notRelevant: [],
    groupWeights: {},
    wholeGroups: [],
    keptSince: expect.any(String),
    confirmed: false,
  });
  expect(prompts[1]).toContain("Kept for the end: Exam 2025");
  expect(session()).toMatchObject({
    working: false,
    chat: [{ from: "tutor", text: "Here is your plan." }],
  });
  // A call that only uses a tool is no failed call.
  expect(db.tables.ai_usage.map(({ failure }) => failure ?? null)).toEqual([
    null,
    null,
  ]);
  expect(db.tables.events.map(({ type }) => type)).toEqual([
    "plan_saved",
    "tutor_replied",
  ]);
});

test("a changed plan that keeps the same exam keeps it since then", async () => {
  useAnswers([plan(), "Done.", plan({ goal: "More" }), "Done."]);
  await tutorTurn(SESSION, 1);
  const since = () =>
    (JSON.parse(fileOf(db, "plan.json")!) as { keptSince: string }).keptSince;
  const first = since();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 60_000 });
  Object.assign(session(), { working: true });
  await tutorTurn(SESSION, 1);
  vi.useRealTimers();
  expect(since()).toBe(first);
});

test("keeping no exam and not knowing the date are both possible", async () => {
  useAnswers([
    plan({ keep_for_end: [], exam_date: "unknown", hours_per_week: 0 }),
    "Done.",
  ]);
  await tutorTurn(SESSION, 1);
  expect(JSON.parse(fileOf(db, "plan.json")!)).toMatchObject({
    examDate: null,
    hoursPerWeek: null,
    keptParts: [],
    keptSince: null,
  });
});

test("a kept exam whose file was deleted stays kept until the Student lets it go", async () => {
  useAnswers([plan(), "Done."]);
  await tutorTurn(SESSION, 1);
  const file = db.tables.course_files.find(({ name }) => name === "map.json")!;
  const map = JSON.parse(String(file.content)) as {
    parts: Array<{ id: string }>;
  };
  file.content = JSON.stringify({
    ...map,
    parts: map.parts.map((part) =>
      part.id === "P2" ? { ...part, gone: true, asked: [] } : part,
    ),
  });
  const keptParts = () =>
    (JSON.parse(fileOf(db, "plan.json")!) as { keptParts: string[] }).keptParts;

  useAnswers([plan({ goal: "Top grade" }), "Done."]);
  Object.assign(session(), { working: true });
  await tutorTurn(SESSION, 1);
  expect(keptParts()).toEqual(["P2"]);

  const prompts = useAnswers([plan({ keep_for_end: [] }), "Done."]);
  Object.assign(session(), { working: true });
  await tutorTurn(SESSION, 1);
  expect(keptParts()).toEqual([]);
  expect(prompts[1]).toContain("No longer kept");
});

test("an exam can be not relevant, but not kept for the end as well", async () => {
  const prompts = useAnswers([
    plan({ not_relevant: ["P2"] }),
    plan({ keep_for_end: [], not_relevant: ["P1"] }),
    plan({ keep_for_end: [], not_relevant: ["P2"] }),
    "Done.",
  ]);
  await tutorTurn(SESSION, 1);
  expect(prompts[1]).toContain("P2 is in keep_for_end and in not_relevant");
  expect(prompts[2]).toContain("Not saved: P1 is no id");
  expect(prompts[3]).toContain("Not relevant: Exam 2025");
  expect(JSON.parse(fileOf(db, "plan.json")!)).toMatchObject({
    keptParts: [],
    notRelevant: ["P2"],
  });
});

test("the same exam once more is not relevant either, and nothing says that a kept one opens", async () => {
  const file = db.tables.course_files.find(({ name }) => name === "map.json")!;
  const map = JSON.parse(String(file.content)) as {
    parts: Array<{ id: string }>;
  };
  const exam = map.parts.find(({ id }) => id === "P2")!;
  file.content = JSON.stringify({
    ...map,
    parts: [...map.parts, { ...exam, id: "P3", repeats: "P2" }],
  });
  const prompts = useAnswers([
    plan(),
    plan({ keep_for_end: [], not_relevant: ["P2"] }),
    "Done.",
  ]);
  await tutorTurn(SESSION, 1);
  expect(JSON.parse(fileOf(db, "plan.json")!)).toMatchObject({
    notRelevant: ["P2", "P3"],
  });
  expect(prompts[2]).not.toContain("No longer kept");

  // The first one's file is deleted: the tutor hears which one is left.
  file.content = JSON.stringify({
    ...map,
    parts: [
      ...map.parts.filter(({ id }) => id !== "P2"),
      { ...exam, id: "P3" },
    ],
  });
  const later = useAnswers([
    plan({ keep_for_end: [], not_relevant: ["P2"] }),
    plan({ keep_for_end: [], not_relevant: ["P3"] }),
    "Done.",
  ]);
  Object.assign(session(), { working: true });
  await tutorTurn(SESSION, 1);
  expect(later[1]).toContain("Not relevant so far: P3 Exam 2025");
  expect(JSON.parse(fileOf(db, "plan.json")!)).toMatchObject({
    notRelevant: ["P3"],
  });
});

test("what the Student decides about a group of exercises is kept with the plan", async () => {
  const [exam] = courseMap.questions;
  changeFile(db, "map.json", {
    groups: [
      { id: "G1", name: "Quick checks", weight: "little" },
      { id: "G2", name: "Empty by now", weight: "little" },
    ],
    questions: [
      exam,
      { ...exam, id: "q2", part: "P1", label: "Check", group: "G1" },
    ],
  });
  const prompts = useAnswers([
    plan({ exercise_groups: [{ id: "G7", counts: "none" }] }),
    plan({ exercise_groups: [{ id: "G1", counts: "none" }] }),
    "Done.",
  ]);
  await tutorTurn(SESSION, 1);
  expect(prompts[1]).toContain("Not saved: G7 is no id of this course");
  expect(prompts[1]).toContain("exercise groups G1");
  expect(prompts[2]).toContain("Quick checks not at all");
  expect(JSON.parse(fileOf(db, "plan.json")!)).toMatchObject({
    groupWeights: { G1: "none" },
  });
});

test("a decision about a group holds until the Student takes it back", async () => {
  const [exam] = courseMap.questions;
  changeFile(db, "map.json", {
    groups: [
      { id: "G1", name: "Quick checks", weight: "little" },
      { id: "G2", name: "Empty by now", weight: "little" },
    ],
    questions: [
      exam,
      { ...exam, id: "q2", part: "P1", label: "Check", group: "G1" },
    ],
  });
  seedPlan(db, []);
  changeFile(db, "plan.json", { groupWeights: { G1: "full", G2: "none" } });
  const weights = () => JSON.parse(fileOf(db, "plan.json")!).groupWeights;
  // The tutor names none of them, and can't know the second one.
  useAnswers([plan(), "Done."]);
  await tutorTurn(SESSION, 1);
  expect(weights()).toEqual({ G1: "full", G2: "none" });

  Object.assign(session(), { working: true });
  useAnswers([
    plan({ exercise_groups: [{ id: "G1", counts: "as_suggested" }] }),
    "Done.",
  ]);
  await tutorTurn(SESSION, 1);
  expect(weights()).toEqual({ G2: "none" });
});

test("whether a decision is about exercises with nothing to solve is kept as it was made", async () => {
  const [exam] = courseMap.questions;
  const idea = { ...exam, part: "P1", group: "G1", weight: "none" };
  const seedMap = (others: object[]) =>
    changeFile(db, "map.json", {
      groups: [{ id: "G1", name: "Ideas", weight: "none" }],
      questions: [exam, { ...idea, id: "q2", label: "Idea 1" }, ...others],
    });
  const decision = (counts: string) => [
    plan({ exercise_groups: [{ id: "G1", counts }] }),
    "Done.",
  ];
  const saved = async () => {
    Object.assign(session(), { working: true });
    await tutorTurn(SESSION, 1);
    return JSON.parse(fileOf(db, "plan.json")!).wholeGroups;
  };
  seedMap([]);
  useAnswers(decision("little"));
  expect(await saved()).toEqual(["G1"]);
  // A real one joins, and the tutor sends the same decision once more.
  seedMap([{ ...idea, id: "q3", label: "Check 1", weight: "little" }]);
  useAnswers(decision("little"));
  expect(await saved()).toEqual(["G1"]);
  // Another decision is about what is there now.
  useAnswers(decision("full"));
  expect(await saved()).toEqual([]);
});

test("a plan with a made-up topic or exam is refused and can be corrected", async () => {
  const prompts = useAnswers([
    plan({ briefly: ["t9"], keep_for_end: ["P1"] }),
    plan(),
    "Done.",
  ]);
  await tutorTurn(SESSION, 1);
  expect(prompts[1]).toContain("Not saved: t9, P1 is no id of this course");
  expect(fileOf(db, "plan.json")).toBeDefined();
});

test("a day that doesn't exist is refused, or the Course could not be opened", async () => {
  const prompts = useAnswers([
    plan({ exam_date: "2027-02-30" }),
    plan({ exam_date: "End of February" }),
    "Which day exactly?",
  ]);
  await tutorTurn(SESSION, 1);
  expect(prompts[1]).toContain("is no day of the calendar");
  expect(prompts[2]).toContain("End of February");
  expect(fileOf(db, "plan.json")).toBeUndefined();
  expect(session()).toMatchObject({ working: false });
});

test("a call the tutor got wrong has one result, and it can go on", async () => {
  const prompts = useAnswers([
    plan({ hours_per_week: "six" }),
    { tool: "search", input: {} },
    plan(),
    "Done.",
  ]);
  await tutorTurn(SESSION, 1);
  const ids = (session().messages as Array<{ role: string; content: unknown }>)
    .filter(({ role }) => role === "tool")
    .flatMap(({ content }) => content as Array<{ toolCallId: string }>)
    .map(({ toolCallId }) => toolCallId);
  expect(ids).toEqual(["call-1", "call-2", "call-3"]);
  expect(prompts).toHaveLength(4);
  expect(fileOf(db, "plan.json")).toBeDefined();
});

test("text beside the last tool call counts when nothing follows", async () => {
  useAnswers([{ ...plan(), text: "This is my proposal." }, " "]);
  await tutorTurn(SESSION, 1);
  expect(session().chat).toEqual([
    { from: "tutor", text: "This is my proposal." },
  ]);
});

test("a failed call tells the Student and keeps the conversation as it was", async () => {
  useAnswers([new Error("broken")]);
  await tutorTurn(SESSION, 1);
  expect(session()).toMatchObject({
    working: false,
    messages: [{ role: "user", content: "The course." }],
    chat: [{ from: "app", text: "The reply did not arrive." }],
  });
  expect(db.tables.events.at(-1)).toMatchObject({ type: "reply_failed" });
});

test("a reply to an earlier turn changes nothing", async () => {
  const prompts = useAnswers(["Late."]);
  session().turn = 2;
  await tutorTurn(SESSION, 1);
  expect(prompts).toHaveLength(0);
  expect(session()).toMatchObject({ working: true, chat: [] });
});

test("what prepares for something new in the exam is not planned briefly", async () => {
  const isNew = { what: "Reading code", topics: ["t2"] };
  const prompts = useAnswers([
    plan({ new_in_exam: [{ ...isNew, topics: ["t9"] }] }),
    plan({ new_in_exam: [isNew] }),
    plan({ new_in_exam: [isNew], briefly: [] }),
    "Here is your plan.",
  ]);
  await tutorTurn(SESSION, 1);
  expect(prompts[1]).toContain("Not saved: t9 is no id of this course");
  expect(prompts[2]).toContain("Not saved: t2 prepares for what is new");
  // The tutor tells the Student what it is.
  expect(prompts[3]).toContain(
    "New in the exam: Reading code (prepared for by: Variance)",
  );
  expect(JSON.parse(fileOf(db, "plan.json")!)).toMatchObject({ briefly: [] });
});
