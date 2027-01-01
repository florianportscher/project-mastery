// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { courseMapSchema } from "@/features/tutoring/domain/course-map";
import { namesSent } from "@/features/tutoring/domain/preparation-calls";
import {
  attemptsOf,
  preparationStory,
} from "@/features/tutoring/domain/preparation-story";
import { topicsByMaterial } from "@/features/tutoring/domain/topics-by-material";
import {
  addLectureAndSolutions,
  giveAnswers,
} from "@/features/tutoring/workflows/preparation-testing";
import {
  COURSE,
  createTutoringDb,
  fileOf,
  SCRIPT,
  STUDENT,
} from "@/features/tutoring/workflows/tutoring-testing";
import { recordedCall } from "@/lib/ai/recorded-call";
import { silenceLogs } from "@/lib/log-testing";
import { diagramText } from "@/lib/run-story";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));
let db = createTutoringDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));

const { prepareCourse, readParts } =
  await import("@/features/tutoring/workflows/prepare-course");

/** Runs a real preparation, whose record the story is told from. */
const prepare = (
  attempt: number,
  over: Parameters<typeof giveAnswers>[0] = {},
) => {
  giveAnswers(over);
  db.tables.preparations.splice(0, 1, {
    course_id: COURSE,
    owner: STUDENT,
    status: "running",
    progress: null,
    failure: null,
    attempt,
    heartbeat_at: new Date().toISOString(),
  });
  return prepareCourse(COURSE, attempt);
};

/** The record as the developer view loads it. */
const attempts = () =>
  attemptsOf(
    db.tables.ai_usage.map((row) => ({
      id: String(row.id),
      at: String(row.created_at),
    })),
    db.tables.events.map((row) => ({
      type: String(row.type),
      data: row.data,
      at: String(row.created_at),
    })),
  );
const recorded = () =>
  db.tables.ai_usage.map((row) =>
    recordedCall(
      {
        id: String(row.id),
        task: String(row.task),
        failure: (row.failure as string | undefined) ?? null,
      },
      db.tables.ai_call_contents.find(
        ({ call_id }) => call_id === row.id,
      ) as Parameters<typeof recordedCall>[1],
    ),
  );
const storyOf = (index: number) => {
  const attempt = attempts().at(index)!;
  const ids = [...attempt.calls, ...attempt.reused];
  return preparationStory(
    attempt,
    recorded().filter(({ id }) => ids.includes(id)),
  )!;
};
const gave = (index = -1) =>
  Object.fromEntries(storyOf(index).steps.map((step) => [step.id, step.gave]));

beforeEach(() => {
  // Each moment is another one, as in the database.
  let now = Date.parse("2026-12-30T10:00:00Z");
  vi.spyOn(Date, "now").mockImplementation(() => (now += 10));
  vi.useFakeTimers({ toFake: ["Date"], now });
  const advance = () => vi.setSystemTime((now += 10));
  db = createTutoringDb();
  for (const table of ["ai_usage", "events"] as const) {
    const push = db.tables[table].push.bind(db.tables[table]);
    db.tables[table].push = (...rows) => {
      advance();
      return push(
        ...rows.map((row) => ({
          ...row,
          created_at: new Date(now).toISOString(),
        })),
      );
    };
  }
  addLectureAndSolutions(db);
  silenceLogs("error", "warn");
  return () => vi.useRealTimers();
});

test("tells what each step of a preparation gave, and about what", async () => {
  await prepare(1);
  expect(attempts()).toMatchObject([
    { number: 1, outcome: "ready", topics: 3, from: null, until: null },
  ]);
  expect(gave()).toEqual({
    find_parts: "2 lectures, 1 old exam, 1 document of solutions",
    cut_topics: "3 topics",
    list_tasks: "2 questions",
    check: "3 topics",
    join_parts:
      "2 lectures in order, no topics taught twice, 2 lectures announced",
    place_questions: "2 questions, 1 without a topic",
    group_exercises: "no exercises outside the old exams, so no call",
    grade_exercises: "no exercises outside the old exams, so no call",
    match_solutions: "1 solution, 0 without a question",
    save: "3 topics",
  });
  const story = storyOf(-1);
  const abouts = (id: string) =>
    story.steps.find((step) => step.id === id)!.calls.map(({ about }) => about);
  expect(abouts("find_parts")).toEqual([
    "Another lecture",
    "Exam 2025",
    "Script",
    "Solutions",
  ]);
  expect(abouts("join_parts")).toEqual(["the whole course"]);
  expect(abouts("place_questions")).toEqual(["Exam 2025"]);
  expect(abouts("match_solutions")).toEqual(["Solutions"]);
  // Every arrow has two ends.
  const ends = [...story.steps, ...story.places].map(({ id }) => id);
  for (const { from, to } of story.flows) {
    expect(ends).toEqual(expect.arrayContaining([from, to]));
  }
  expect(diagramText(story)).toContain("cut_topics");
});

test("the work before the start belongs to it, and stored answers are named", async () => {
  giveAnswers();
  await readParts(
    { courseId: COURSE, attempt: null },
    { id: "D1", materialId: SCRIPT, name: "Script" },
  );
  await prepare(1, { join_parts: [new Error("down"), new Error("down")] });
  await prepare(2);

  const [first, second] = attempts();
  expect(first).toMatchObject({ outcome: "failed", reused: [] });
  expect(second).toMatchObject({ outcome: "ready" });
  const tasks = (ids: string[]) =>
    recorded()
      .filter(({ id }) => ids.includes(id))
      .map(({ task }) => task)
      .toSorted();
  expect(tasks(first!.calls)).toEqual([
    "cut_topics",
    "cut_topics",
    "find_parts",
    "find_parts",
    "find_parts",
    "find_parts",
    "join_parts",
    "join_parts",
    "list_tasks",
  ]);
  expect(tasks(second!.calls)).toEqual([
    "join_parts",
    "match_solutions",
    "place_questions",
  ]);
  expect(second!.reused).toHaveLength(7);
  expect(gave(0)).toMatchObject({ join_parts: null, save: null });
  expect(gave(1)).toMatchObject({ cut_topics: "3 topics" });
  const used = storyOf(1).steps.find(({ id }) => id === "cut_topics")!;
  expect(used.calls.every(({ reused }) => reused)).toBe(true);
});

test("an update tells what was new, and that the rest needed no call", async () => {
  const late = db.tables.materials.splice(2);
  await prepare(1);
  db.tables.materials.push(...late);
  await prepare(2);
  const { about, steps } = storyOf(-1);
  expect(about).toContain("New: Another lecture, Solutions.");
  const callsOf = (id: string) =>
    steps.find((step) => step.id === id)!.calls.map((call) => call.about);
  expect(callsOf("find_parts")).toEqual(["Another lecture", "Solutions"]);
  expect(steps.find(({ id }) => id === "list_tasks")!.gave).toContain(
    "nothing new to look at",
  );
});

test("a step without a call says why", async () => {
  db.tables.materials = db.tables.materials.filter(({ id }) => id === SCRIPT);
  await prepare(1);
  expect(gave()).toMatchObject({
    list_tasks: "no exam and no exercises, so no call",
    join_parts: expect.stringContaining("so no call"),
    place_questions: expect.stringContaining("so no call"),
    match_solutions: expect.stringContaining("so no call"),
  });
});

test("contents that were cleared are told as such, and old steps not at all", async () => {
  await prepare(1);
  db.tables.ai_call_contents = [];
  expect(gave()).toMatchObject({
    find_parts: "done, but the record doesn't hold what came out",
    save: "3 topics",
  });
  db.tables.ai_usage[0]!.task = "map_part";
  expect(storyOf(-1)).toBeNull();
});

test("the numbers in an answer have the names they were sent with", async () => {
  await prepare(1);
  const names = (task: string) =>
    namesSent(recorded().find((call) => call.task === task)!);
  expect(names("join_parts")).toMatchObject({
    "topic 1": "Test: What is Test? (Test)",
    "again 2": "Mean: What is Mean? (Mean)",
  });
  expect(names("place_questions")).toMatchObject({
    "topic 2": expect.stringContaining("Variance"),
    // Announced lectures are numbered on.
    "topic 4": "Regression",
    "question 1": "Problem 1 (a): Compute the variance",
  });
  expect(names("match_solutions")).toMatchObject({
    "question 2": "Problem 1 (b): Find a path",
  });
  expect(names("cut_topics")).toEqual({});
});

test("each Material shows what became of all its passages", async () => {
  await prepare(1);
  const map = courseMapSchema.parse(JSON.parse(fileOf(db, "map.json")!));
  const rows = topicsByMaterial(map, []).map(({ name, parts }) => [
    name,
    parts.flatMap((part) =>
      part.rows.map((row) =>
        row.kind === "topic"
          ? row.topic.id
          : row.kind === "aside"
            ? row.why
            : row.kind === "question"
              ? `${row.question.id} ${row.topic?.id ?? "no topic"}`
              : `solves ${row.of.map(({ id }) => id).join()}`,
      ),
    ),
  ]);
  expect(rows).toEqual([
    ["Another lecture", ["organisation", "t3"]],
    ["Exam 2025", ["q1 t2", "q2 no topic"]],
    ["Script", ["t1", "t2"]],
    ["Solutions", ["solves q1"]],
  ]);
});
