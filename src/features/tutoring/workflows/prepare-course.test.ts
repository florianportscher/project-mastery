// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import {
  answersModel,
  COURSE,
  createTutoringDb,
  fileOf,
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

const { prepareCourse } = await import("./prepare-course");

const section = (title: string, page: number) => ({
  title,
  pageFrom: page,
  pageTo: page,
  kind: "lecture",
  topics: `- ${title}: an idea`,
  uses: "",
  assumes: "",
});
const listed = (over: object) => ({
  sections: [],
  tasks: [],
  facts: [],
  ...over,
});
const topic = (title: string, over: object = {}) => ({
  title,
  question: `What is ${title}?`,
  ability: `Computes ${title}`,
  buildsOn: "",
  confusedWith: "",
  sections: [],
  ...over,
});

const kept = { title: "", question: "", ability: "", confusedWith: "" };

/**
 * The answers of a preparation without trouble: two topics, and one question
 * that neither of them answers.
 */
const outlines = () => [
  listed({ sections: [section("Mean", 1)] }),
  listed({ sections: [section("Variance", 30)] }),
  listed({
    tasks: [
      {
        title: "Problem 1",
        pageFrom: 1,
        pageTo: 1,
        kind: "exam",
        points: 10,
        parts: [
          { label: "(a)", points: 8, asks: "Compute the variance" },
          { label: "(b)", points: 2, asks: "Find a path" },
        ],
        asks: "Compute the variance",
      },
    ],
    facts: ["90 minutes"],
  }),
];
const parts = () => [
  {
    topics: [
      topic("Mean", { sections: ["S1"] }),
      topic("Variance", { sections: ["S2"] }),
    ],
  },
];
const joins = () => [
  {
    course: "Statistics for beginners.",
    order: [
      { ...kept, keys: ["a1"], weight: "low", buildsOn: [] },
      { ...kept, keys: ["a2"], weight: "high", buildsOn: ["a1"] },
    ],
  },
];
const tasks = () => [
  {
    questions: [
      { id: "T1.1", main: "t2", also: ["t1"], missing: "" },
      { id: "T1.2", main: "none", also: [], missing: "Search" },
    ],
  },
];
const gaps = () => [
  {
    places: [],
    abilities: [],
    topics: [
      {
        ...topic("Search"),
        buildsOn: [],
        sections: undefined,
        entries: ["T1.2"],
      },
    ],
  },
];

function useAnswers(over: {
  outline?: object[];
  map_part?: object[];
  map_join?: object[];
  map_tasks?: object[];
  map_gaps?: object[];
}) {
  const models = {
    outline: answersModel(over.outline ?? outlines()),
    map_part: answersModel(over.map_part ?? parts()),
    map_join: answersModel(over.map_join ?? joins()),
    map_tasks: answersModel(over.map_tasks ?? tasks()),
    map_gaps: answersModel(over.map_gaps ?? gaps()),
  };
  useMockModels({
    outline: models.outline.model,
    map_part: models.map_part.model,
    map_join: models.map_join.model,
    map_tasks: models.map_tasks.model,
    map_gaps: models.map_gaps.model,
  });
  return models;
}

const start = () =>
  db.tables.preparations.push({
    course_id: COURSE,
    owner: STUDENT,
    status: "running",
    progress: null,
    failure: null,
    attempt: 1,
    heartbeat_at: new Date().toISOString(),
  });
const preparation = () => db.tables.preparations[0];
/** What AI Gateway answers once the budget set in Vercel is used up. */
const spent = () =>
  Object.assign(new Error("Team budget exceeded."), {
    name: "GatewayInternalServerError",
  });

beforeEach(() => {
  db = createTutoringDb();
  start();
  silenceLogs("error", "warn");
});

test("asks about all pages at the same time", async () => {
  const models = useAnswers({});
  const { model } = models.outline;
  const answer = model.doStream;
  let inFlight = 0;
  const all = Promise.withResolvers<void>();
  // No call is answered before every one is under way.
  model.doStream = async (options) => {
    if (++inFlight === outlines().length) all.resolve();
    await all.promise;
    return answer(options);
  };

  await prepareCourse(COURSE, 1);

  expect(preparation()).toMatchObject({ status: "ready" });
});

test("a Course becomes a map of topics, and nothing is left without a place", async () => {
  const models = useAnswers({});

  await prepareCourse(COURSE, 1);

  expect(preparation()).toMatchObject({
    status: "ready",
    failure: null,
    progress: null,
  });
  const map = fileOf(db, "toc.md")!;
  expect(map).toContain("Statistics for beginners.");
  expect(map).toContain("## t1 Mean");
  expect(map).toMatch(
    /## t2 Variance[^#]*builds on: t1[^#]*sections: S2\ntasks: T1\.1\n[^#]*weight: high/,
  );
  // Only the old exam asks for it: a topic without a section, at the end.
  expect(map).toMatch(/## t3 Search[^#]*sections: -\ntasks: T1\.2\n/);
  expect(models.outline.prompts[0]).toContain("Document: Script");
  expect(models.outline.prompts[0]).toContain("## 1 Mean");
  expect(models.outline.prompts[1]).toContain("[p. 30, content]");
  expect(models.map_part.prompts[0]).toContain("AT MOST 3 TOPICS");
  expect(models.map_join.prompts[0]).toContain("90 minutes (Exam 2025)");
  expect(models.map_join.prompts[0]).toContain("Computes Variance");
  expect(models.map_tasks.prompts[0]).toContain("T1.2 (b) (points: 2)");
  expect(models.map_gaps.prompts[0]).toContain(
    "T1.2 (Search, in: Problem 1): Find a path",
  );
  expect(models.map_gaps.prompts[0]).toContain(
    "T1.1 (now t2, in: Problem 1): Compute the variance",
  );
  expect(JSON.parse(fileOf(db, "outline.json")!).documents).toHaveLength(2);

  expect(db.tables.events.map(({ type }) => type)).toEqual([
    "preparation_started",
    "preparation_finished",
  ]);
  expect(db.tables.ai_usage).toHaveLength(7);
  for (const row of [...db.tables.ai_usage, ...db.tables.events]) {
    expect(row).toMatchObject({
      owner: STUDENT,
      course_id: COURSE,
      run_kind: "prepare",
      run_id: COURSE,
    });
  }
});

test("a question the last call passes over is asked for once more", async () => {
  const nothing = { places: [], abilities: [], topics: [] };
  const found = useAnswers({ map_gaps: [nothing, ...gaps()] });
  await prepareCourse(COURSE, 1);
  expect(found.map_gaps.prompts).toHaveLength(2);
  expect(fileOf(db, "toc.md")).toContain("## t3 Search");
});

test("a question about the missing chapter moves to its new topic", async () => {
  const [filled] = gaps();
  const topics = filled!.topics.map((each) => ({
    ...each,
    entries: ["T1.2", "T1.1"],
  }));
  useAnswers({ map_gaps: [{ ...filled, topics }] });
  await prepareCourse(COURSE, 1);
  const map = fileOf(db, "toc.md");
  expect(map).toMatch(/## t2 Variance[^#]*tasks: -\n/);
  expect(map).toMatch(/## t3 Search[^#]*tasks: T1\.2, T1\.1\n/);
});

test("an exercise may have no place, a question of an old exam is asked again", async () => {
  const nowhere = {
    places: [{ entry: "T1.2", topics: [] }],
    abilities: [],
    topics: [],
  };
  const exam = useAnswers({ map_gaps: [nowhere, ...gaps()] });
  await prepareCourse(COURSE, 1);
  expect(exam.map_gaps.prompts).toHaveLength(2);

  db = createTutoringDb();
  start();
  const lists = outlines().map((list) => ({
    ...list,
    tasks: list.tasks.map((task: object) => ({ ...task, kind: "exercise" })),
  }));
  const exercise = useAnswers({ outline: lists, map_gaps: [nowhere] });
  await prepareCourse(COURSE, 1);
  expect(exercise.map_gaps.prompts).toHaveLength(1);
  expect(preparation()).toMatchObject({ status: "ready" });

  // A topic that doesn't exist is no such answer.
  db = createTutoringDb();
  start();
  const unknown = { ...nowhere, places: [{ entry: "T1.2", topics: ["t9"] }] };
  const again = useAnswers({ outline: lists, map_gaps: [unknown, ...gaps()] });
  await prepareCourse(COURSE, 1);
  expect(again.map_gaps.prompts).toHaveLength(2);
});

test("one without a place in the end is on record", async () => {
  const nothing = { places: [], abilities: [], topics: [] };
  useAnswers({ map_gaps: [nothing, nothing] });
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({ status: "ready" });
  expect(db.tables.events.at(-1)).toMatchObject({
    type: "preparation_finished",
    data: { topics: 2, unplaced: ["T1.2"] },
  });
});

test("a Course with only printed solutions gets its topics from them", async () => {
  const solution = { ...section("Solution 1", 1), kind: "solution" };
  const found = useAnswers({
    outline: [listed({ sections: [solution] }), listed({}), listed({})],
    map_part: [{ topics: [topic("Mean")] }],
    map_join: [
      {
        course: "",
        order: [{ ...kept, keys: ["a1"], weight: "low", buildsOn: [] }],
      },
    ],
    map_tasks: [
      { questions: [{ id: "S1", main: "t1", also: [], missing: "" }] },
    ],
  });
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({ status: "ready" });
  expect(found.map_part.prompts[0]).toContain("Solution 1: an idea");
});

test("new topics end the plan and the briefing made for earlier ones", async () => {
  useAnswers({});
  const own = { course_id: COURSE, owner: STUDENT };
  const plan = {
    examDate: null,
    hoursPerWeek: null,
    goal: "",
    background: "",
    wishes: "",
    briefly: ["t1"],
    leftOut: [],
    known: [],
    lockedMaterialIds: [],
    confirmed: true,
  };
  db.tables.course_files.push({
    ...own,
    name: "plan.json",
    content: JSON.stringify(plan),
  });
  db.tables.sessions.push({ ...own, id: "s1", kind: "briefing" });
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({ status: "ready" });
  expect(fileOf(db, "plan.json")).toBeUndefined();
  expect(db.tables.sessions).toEqual([]);
});

test("a useless answer is asked for once more", async () => {
  useAnswers({ map_join: [{ order: "nonsense" }, ...joins()] });
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({ status: "ready" });
});

test("two useless answers end it with a reason, and no map", async () => {
  useAnswers({ map_part: [{ topics: 1 }, new Error("broken")] });
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({
    status: "failed",
    failure: "The AI gave no usable answer. Please try again.",
  });
  expect(fileOf(db, "toc.md")).toBeUndefined();
  expect(db.tables.events.at(-1)).toMatchObject({
    type: "preparation_failed",
  });
});

test("a used-up limit ends it with the limit's words", async () => {
  const models = useAnswers({});
  db.tables.ai_usage.push({
    owner: STUDENT,
    course_id: COURSE,
    cost_usd: 1000,
    created_at: new Date().toISOString(),
  });
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({
    status: "failed",
    failure: expect.stringMatching(/limit|budget/i),
  });
  expect(models.outline.prompts).toHaveLength(0);
});

test("after a used-up budget, the next attempt makes only the missing calls", async () => {
  const first = useAnswers({ map_join: [spent()] });
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({
    status: "failed",
    failure: expect.stringContaining("budget is used up"),
  });
  expect(first.map_join.prompts).toHaveLength(1);

  Object.assign(preparation()!, { status: "running", attempt: 2 });
  const second = useAnswers({});
  await prepareCourse(COURSE, 2);

  expect(preparation()).toMatchObject({ status: "ready" });
  expect(second.outline.prompts).toHaveLength(0);
  expect(second.map_part.prompts).toHaveLength(0);
  expect(second.map_join.prompts).toHaveLength(1);
  expect(fileOf(db, "toc.md")).toContain("## t2 Variance");
  // Once the Course is ready only the lists of the Materials are kept.
  const files = () => db.tables.course_files.map(({ name }) => String(name));
  expect(
    files()
      .filter((name) => !name.includes("/outline/"))
      .sort(),
  ).toEqual(["outline.json", "toc.md"]);
  expect(files()).toHaveLength(5);

  // So with the topics cleared, only they are made again.
  db.tables.course_files = db.tables.course_files.filter(({ name }) =>
    String(name).startsWith("answers/outline/"),
  );
  Object.assign(preparation()!, { status: "running", attempt: 3 });
  const third = useAnswers({});
  await prepareCourse(COURSE, 3);
  expect(preparation()).toMatchObject({ status: "ready" });
  expect(third.outline.prompts).toHaveLength(0);
  expect(third.map_part.prompts).toHaveLength(1);
});

test("answers without any topic are not kept for the next attempt", async () => {
  useAnswers({ map_part: [{ topics: [] }] });
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({
    status: "failed",
    failure: "No topic was found in these materials.",
  });

  Object.assign(preparation()!, { status: "running", attempt: 2 });
  useAnswers({});
  await prepareCourse(COURSE, 2);
  expect(preparation()).toMatchObject({ status: "ready" });
});

test("a developer's changed settings make the calls again", async () => {
  useAnswers({ map_join: [spent()] });
  await prepareCourse(COURSE, 1);
  db.tables.profiles.push({ id: STUDENT, developer: true });
  db.tables.ai_task_settings.push({
    owner: STUDENT,
    task: "map_part",
    model_id: null,
    effort: "low",
    instructions: null,
  });

  Object.assign(preparation()!, { status: "running", attempt: 2 });
  const second = useAnswers({});
  await prepareCourse(COURSE, 2);
  expect(preparation()).toMatchObject({ status: "ready" });
  expect(second.outline.prompts).toHaveLength(0);
  expect(second.map_part.prompts).toHaveLength(1);
});

test("an earlier answer of another form is asked for again", async () => {
  useAnswers({ map_join: [spent()] });
  await prepareCourse(COURSE, 1);
  for (const file of db.tables.course_files) {
    if (String(file.name).startsWith("answers/")) file.content = "{}";
  }

  Object.assign(preparation()!, { status: "running", attempt: 2 });
  const second = useAnswers({});
  await prepareCourse(COURSE, 2);

  expect(preparation()).toMatchObject({ status: "ready" });
  expect(second.outline.prompts).toHaveLength(3);
});

test("an attempt that is no longer the Course's changes nothing", async () => {
  const models = useAnswers({});
  preparation()!.attempt = 2;
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({ status: "running", attempt: 2 });
  expect(models.outline.prompts).toHaveLength(0);
  expect(db.tables.events).toEqual([]);
});
