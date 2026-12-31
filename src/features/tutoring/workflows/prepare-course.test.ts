// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import {
  courseMapSchema,
  oldExams,
  type CourseMap,
} from "@/features/tutoring/domain/course-map";
import {
  addLectureAndSolutions,
  TESTING,
  giveAnswers,
  usual,
} from "@/features/tutoring/workflows/preparation-testing";
import {
  COURSE,
  createTutoringDb,
  fileOf,
  STUDENT,
} from "@/features/tutoring/workflows/tutoring-testing";
import { silenceLogs } from "@/lib/log-testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));
let db = createTutoringDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));

const { prepareCourse, readParts } = await import("./prepare-course");

const addFiles = () => addLectureAndSolutions(db);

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
const again = (attempt: number) =>
  Object.assign(preparation()!, { status: "running", attempt });
const storedMap = (): CourseMap =>
  courseMapSchema.parse(JSON.parse(fileOf(db, "map.json")!));
/** What AI Gateway answers once the budget set in Vercel is used up. */
const spent = () =>
  Object.assign(new Error("Team budget exceeded."), {
    name: "GatewayInternalServerError",
  });

beforeEach(() => {
  db = createTutoringDb();
  addFiles();
  start();
  silenceLogs("error", "warn");
});

test("the Materials become topics by lecture, with their questions and solutions", async () => {
  const models = giveAnswers();

  await prepareCourse(COURSE, 1);

  expect(preparation()).toMatchObject({
    status: "ready",
    failure: null,
    progress: null,
  });
  const map = storedMap();
  expect(map.parts.map(({ id, title, kind }) => [id, title, kind])).toEqual([
    ["P1", "Script", "teaching"],
    ["P2", "Another lecture", "teaching"],
    ["P3", "Exam 2025", "exam"],
    ["P4", "Solutions", "solutions"],
  ]);
  expect(map.topics.map(({ id, part, title }) => [id, part, title])).toEqual([
    ["t1", "P1", "Mean"],
    ["t2", "P1", "Variance"],
    ["t3", "P2", "Test"],
  ]);
  expect(map.topics.map(({ needs }) => needs)).toEqual([[], ["t1"], ["t2"]]);
  // Only what a Material prints is announced.
  expect(map.announced).toEqual([
    { id: "a1", title: "Regression", after: "P2" },
  ]);
  const [variance, path] = map.questions;
  expect(variance).toMatchObject({
    label: "Problem 1 (a)",
    points: 8,
    topic: "t2",
  });
  // Found in another file.
  const solutions = map.documents.find(({ name }) => name === "Solutions")!;
  expect(variance!.solutions).toEqual([
    { document: solutions.id, from: 1, to: 1, pageFrom: 1, pageTo: 1 },
  ]);
  expect(path).toMatchObject({ topic: null, announced: null, solutions: [] });

  expect(models.cut_topics.prompts).toHaveLength(2);
  expect(models.cut_topics.prompts.join()).toContain("[2] p. 30, content");
  expect(models.place_questions.prompts[0]).toContain("2. Variance");
  // The calls behind each part can be looked up.
  const calls = db.tables.ai_usage.map(({ id }) => id);
  const named = map.parts.flatMap((part) => Object.values(part.calls).flat());
  expect([...named, ...map.calls.join_parts!].toSorted()).toEqual(
    calls.toSorted(),
  );

  expect(db.tables.events.map(({ type }) => type)).toEqual([
    "preparation_started",
    "preparation_finished",
  ]);
  expect(db.tables.events.at(-1)!.data).toEqual({
    topics: 3,
    announced: ["Regression"],
    questions: 2,
    uncovered: ["Problem 1 (b)"],
  });
  for (const row of [...db.tables.ai_usage, ...db.tables.events]) {
    expect(row).toMatchObject({
      owner: STUDENT,
      course_id: COURSE,
      run_kind: "prepare",
      run_id: COURSE,
    });
  }
});

test("the order of the uploads changes nothing", async () => {
  giveAnswers();
  await prepareCourse(COURSE, 1);
  const map = storedMap();
  const withoutCalls = (whole: CourseMap) => ({
    ...whole,
    calls: {},
    parts: whole.parts.map((part) => ({ ...part, calls: {} })),
  });

  db = createTutoringDb();
  addFiles();
  db.tables.materials.reverse();
  db.tables.chunks.reverse();
  start();
  giveAnswers();
  await prepareCourse(COURSE, 1);

  expect(withoutCalls(storedMap())).toEqual(withoutCalls(map));
});

test("asks about all Materials at the same time", async () => {
  const models = giveAnswers();
  const { model } = models.find_parts;
  const answer = model.doStream;
  let inFlight = 0;
  const all = Promise.withResolvers<void>();
  // No call is answered before every one is under way.
  model.doStream = async (options) => {
    if (++inFlight === db.tables.materials.length) all.resolve();
    await all.promise;
    return answer(options);
  };

  await prepareCourse(COURSE, 1);

  expect(preparation()).toMatchObject({ status: "ready" });
});

test("one lecture alone needs no call to put it in order", async () => {
  db = createTutoringDb();
  db.tables.materials.pop();
  start();
  const models = giveAnswers();
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({ status: "ready" });
  expect(storedMap().topics).toHaveLength(2);
  for (const task of ["join_parts", "place_questions"] as const) {
    expect(models[task].prompts).toHaveLength(0);
  }
});

test("without a lecture it ends with what is missing", async () => {
  db = createTutoringDb();
  db.tables.materials.shift();
  start();
  giveAnswers();
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({
    status: "failed",
    failure: expect.stringContaining("no lecture or script"),
  });
  // The next attempt asks again.
  expect(db.tables.course_files).toEqual([]);
});

test("what was asked when a Material was read isn't asked again", async () => {
  giveAnswers();
  db.tables.preparations = [];
  const [script] = db.tables.materials;
  const parts = await readParts(
    { courseId: COURSE, attempt: null },
    { id: "D1", materialId: String(script!.id), name: "Script" },
  );
  expect(parts[0]!.topics).toHaveLength(2);
  const early = db.tables.ai_usage.length;
  expect(early).toBe(2);

  start();
  const models = giveAnswers();
  await prepareCourse(COURSE, 1);

  expect(preparation()).toMatchObject({ status: "ready" });
  expect(models.find_parts.prompts).toHaveLength(3);
  expect(models.cut_topics.prompts).toHaveLength(1);
  // In the finished map its passages have the numbers of this preparation.
  const { documents, topics } = storedMap();
  const id = documents.find(({ name }) => name === "Script")!.id;
  expect(topics[0]!.places[0]!.document).toBe(id);
  expect(
    db.tables.events.filter(({ type }) => type === "answer_reused"),
  ).toHaveLength(early);
});

test("a Material read while a preparation runs is left to that one", async () => {
  const models = giveAnswers();
  await expect(
    readParts(
      { courseId: COURSE, attempt: null },
      { id: "D1", materialId: TESTING, name: "Another lecture" },
    ),
  ).rejects.toThrow();
  expect(models.find_parts.prompts).toHaveLength(0);
});

test("new topics end the plan and the briefing made for earlier ones", async () => {
  giveAnswers();
  const own = { course_id: COURSE, owner: STUDENT };
  db.tables.course_files.push({ ...own, name: "plan.json", content: "{}" });
  db.tables.sessions.push({ ...own, id: "s1", kind: "briefing" });
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({ status: "ready" });
  expect(fileOf(db, "plan.json")).toBeUndefined();
  expect(db.tables.sessions).toEqual([]);
});

test("an answer that is no use is asked for once more", async () => {
  // Every passage a topic of its own, and no such passage.
  const useless = [{ order: "nonsense" }, { ...usual.join_parts() }];
  const models = giveAnswers({
    join_parts: useless,
    find_parts: (() => {
      let first = true;
      return (sent: string) => {
        if (!first || !sent.includes("Script")) return usual.find_parts(sent);
        first = false;
        return { parts: [{ title: "Script", kind: "teaching", from: 99 }] };
      };
    })(),
  });
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({ status: "ready" });
  expect(models.join_parts.prompts).toHaveLength(2);
  expect(models.find_parts.prompts).toHaveLength(5);
});

test("two useless answers end it with a reason, and no map", async () => {
  giveAnswers({ join_parts: [{ order: 1 }, new Error("broken")] });
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({
    status: "failed",
    failure: "The AI gave no usable answer. Please try again.",
  });
  expect(fileOf(db, "map.json")).toBeUndefined();
  expect(db.tables.events.at(-1)).toMatchObject({
    type: "preparation_failed",
  });
});

test("a used-up limit ends it with the limit's words", async () => {
  const models = giveAnswers();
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
  expect(models.find_parts.prompts).toHaveLength(0);
});

test("after a used-up budget, the next attempt makes only the missing calls", async () => {
  const first = giveAnswers({ join_parts: [spent()] });
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({
    status: "failed",
    failure: expect.stringContaining("budget is used up"),
  });
  expect(first.join_parts.prompts).toHaveLength(1);

  again(2);
  const second = giveAnswers();
  await prepareCourse(COURSE, 2);

  expect(preparation()).toMatchObject({ status: "ready" });
  expect(second.find_parts.prompts).toHaveLength(0);
  expect(second.cut_topics.prompts).toHaveLength(0);
  expect(second.join_parts.prompts).toHaveLength(1);
  // Once the Course is ready only the answers about each Material are kept:
  // four times its parts, two lectures and one exam.
  const files = () => db.tables.course_files.map(({ name }) => String(name));
  expect(files().filter((name) => !name.includes("/outline/"))).toEqual([
    "map.json",
  ]);
  expect(files()).toHaveLength(8);
  // What the database allows as a name.
  for (const name of files())
    expect(name).toMatch(/^[a-z0-9][a-z0-9./-]{0,99}$/);
});

test("with one more file only that one is looked through", async () => {
  const [solutions] = db.tables.materials.splice(3, 1);
  giveAnswers();
  await prepareCourse(COURSE, 1);
  expect(storedMap().documents).toHaveLength(3);

  db.tables.materials.push(solutions!);
  again(2);
  const models = giveAnswers();
  await prepareCourse(COURSE, 2);

  expect(models.find_parts.prompts).toHaveLength(1);
  expect(models.cut_topics.prompts).toHaveLength(0);
  expect(models.list_tasks.prompts).toHaveLength(0);
  expect(storedMap().questions[0]!.solutions).toHaveLength(1);
});

test("a developer's changed settings make the calls again", async () => {
  giveAnswers({ join_parts: [spent()] });
  await prepareCourse(COURSE, 1);
  db.tables.profiles.push({ id: STUDENT, developer: true });
  db.tables.ai_task_settings.push({
    owner: STUDENT,
    task: "cut_topics",
    model_id: null,
    effort: "low",
    instructions: null,
  });

  again(2);
  const second = giveAnswers();
  await prepareCourse(COURSE, 2);
  expect(preparation()).toMatchObject({ status: "ready" });
  expect(second.find_parts.prompts).toHaveLength(0);
  expect(second.cut_topics.prompts).toHaveLength(2);
});

test("a stored answer of another form is asked for again", async () => {
  giveAnswers({ join_parts: [spent()] });
  await prepareCourse(COURSE, 1);
  for (const file of db.tables.course_files) {
    file.content = JSON.stringify({ call: "old", output: {} });
  }

  again(2);
  const second = giveAnswers();
  await prepareCourse(COURSE, 2);

  expect(preparation()).toMatchObject({ status: "ready" });
  expect(second.find_parts.prompts).toHaveLength(4);
});

test("an attempt that is no longer the Course's changes nothing", async () => {
  const models = giveAnswers();
  preparation()!.attempt = 2;
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({ status: "running", attempt: 2 });
  expect(models.find_parts.prompts).toHaveLength(0);
  expect(db.tables.events).toEqual([]);
});

test("a question that the answer forgot is asked about again, alone", async () => {
  const models = giveAnswers({
    place_questions: [
      { placed: [{ question: 1, topic: 2 }] },
      { placed: [{ question: 1, topic: 1 }] },
    ],
  });
  await prepareCourse(COURSE, 1);
  expect(storedMap().questions.map(({ topic }) => topic)).toEqual(["t2", "t1"]);
  const [, second] = models.place_questions.prompts;
  expect(second).toContain("1. Problem 1 (b)");
  expect(second).not.toContain("Problem 1 (a): Compute");
  const exam = storedMap().parts.find(({ kind }) => kind === "exam")!;
  expect(exam.calls.place_questions).toHaveLength(2);
});

test("a question that is forgotten every time doesn't pass for one that nothing teaches", async () => {
  giveAnswers({
    place_questions: () => ({ placed: [{ question: 9, topic: 2 }] }),
  });
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({ status: "failed" });
});

test("an exam in which no task is found is asked about twice, and stays an old exam", async () => {
  const models = giveAnswers({ list_tasks: () => ({ tasks: [] }) });
  await prepareCourse(COURSE, 1);
  expect(preparation()).toMatchObject({ status: "ready" });
  expect(models.list_tasks.prompts).toHaveLength(2);
  const [exam] = oldExams(storedMap());
  expect(exam!.part).toMatchObject({
    title: "Exam 2025",
    aside: [{ why: "no question was found here" }],
  });
});

test("a long collection of tasks goes out in portions", async () => {
  const exam = db.tables.materials.find(({ name }) => name === "Exam 2025")!;
  const [first] = db.tables.chunks.filter(
    ({ material_id }) => material_id === exam.id,
  );
  for (let position = 1; position < 40; position++) {
    db.tables.chunks.push({
      ...first,
      id: `task-${position}`,
      position,
      heading: `Problem ${position + 1}`,
      markdown: "Compute it. ".repeat(250),
    });
  }
  const models = giveAnswers({
    list_tasks: (sent) => {
      const numbers = [...sent.matchAll(/^\[(\d+)\]/gm)].map(([, n]) => +n!);
      return {
        tasks: numbers.map((from) => ({
          label: `Problem ${from}`,
          from,
          to: from,
          points: 1,
          questions: [],
        })),
      };
    },
    place_questions: (sent) => ({
      placed: [...sent.split("QUESTIONS\n")[1]!.matchAll(/^(\d+)\./gm)].map(
        ([, question]) => ({ question: +question!, topic: 1 }),
      ),
    }),
  });
  await prepareCourse(COURSE, 1);

  const { questions } = storedMap();
  expect(questions).toHaveLength(40);
  expect(questions.every(({ topic }) => topic === "t1")).toBe(true);
  for (const task of ["list_tasks", "place_questions"] as const) {
    expect(models[task].prompts.length).toBeGreaterThan(2);
    for (const prompt of models[task].prompts) {
      expect(prompt.length).toBeLessThan(60_000);
    }
  }
});
