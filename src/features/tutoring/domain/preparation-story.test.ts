// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import {
  attemptsOf,
  preparationStory,
} from "@/features/tutoring/domain/preparation-story";
import { namesSent } from "@/features/tutoring/domain/preparation-calls";
import { topicsByMaterial } from "@/features/tutoring/domain/topics-by-material";
import { topicOrigin } from "@/features/tutoring/domain/topic-origin";
import { parseMapText } from "@/features/tutoring/domain/course-map";
import { outlineSchema } from "@/features/tutoring/domain/outline";
import {
  answersModel,
  COURSE,
  createTutoringDb,
  fileOf,
  STUDENT,
} from "@/features/tutoring/workflows/tutoring-testing";
import { recordedCall } from "@/lib/ai/recorded-call";
import { useMockModels } from "@/lib/ai/testing";
import { silenceLogs } from "@/lib/log-testing";
import { diagramText } from "@/lib/run-story";
import type { Json } from "@/lib/supabase/database.types";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));
let db = createTutoringDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));
const { prepareCourse } =
  await import("@/features/tutoring/workflows/prepare-course");

const section = (title: string, page: number, kind = "lecture") => ({
  title,
  pageFrom: page,
  pageTo: page + 1,
  kind,
  topics: `- ${title}: an idea`,
  uses: "",
  assumes: "",
});
const exam = {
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
};
const draft = (title: string, sections: string[]) => ({
  title,
  question: `What is ${title}?`,
  ability: `Computes ${title}`,
  buildsOn: "",
  confusedWith: "",
  sections,
});
const kept = { question: "", ability: "", confusedWith: "", buildsOn: [] };

const answers = () => ({
  outline: [
    {
      sections: [section("Agenda", 1, "information"), section("Mean (x)", 2)],
      tasks: [],
      facts: [],
    },
    { sections: [section("Variance", 30)], tasks: [], facts: ["90 minutes"] },
    { sections: [], tasks: [exam], facts: [] },
  ],
  map_part: [{ topics: [draft("Mean", ["S2"]), draft("Variance", ["S3"])] }],
  map_join: [
    {
      course: "Statistics.",
      order: [
        {
          ...kept,
          title: "Mean and variance",
          keys: ["a1", "a2"],
          weight: "high",
        },
      ],
    },
  ],
  map_tasks: [
    {
      questions: [
        { id: "T1.1", main: "t1", also: [], missing: "" },
        { id: "T1.2", main: "none", also: [], missing: "Search" },
      ],
    },
  ],
  map_gaps: [
    {
      places: [],
      abilities: [],
      topics: [{ ...draft("Search", []), buildsOn: [], entries: ["T1.2"] }],
    },
  ],
});

const usePreparation = (
  attempt: number,
  over: Partial<Record<keyof ReturnType<typeof answers>, unknown[]>> = {},
) => {
  const all = { ...answers(), ...over };
  useMockModels(
    Object.fromEntries(
      Object.entries(all).map(([task, list]) => [
        task,
        answersModel(list as object[]).model,
      ]),
    ),
  );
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
function record() {
  const calls = db.tables.ai_usage.map((row) => ({
    id: String(row.id),
    task: String(row.task),
    at: String(row.created_at),
    failure: (row.failure as string | undefined) ?? null,
  }));
  const attempts = attemptsOf(
    calls,
    db.tables.events.map(({ type, data, created_at }) => ({
      type: String(type),
      data,
      at: String(created_at),
    })),
  );
  const read = (ids: string[]) =>
    calls
      .filter(({ id }) => ids.includes(id))
      .map((call) => {
        const row = db.tables.ai_call_contents.find(
          ({ call_id }) => call_id === call.id,
        );
        return recordedCall(call, {
          request: row!.request as Json,
          response: (row!.response as Json | undefined) ?? null,
        });
      });
  return attempts.map((attempt) => {
    const own = read([...attempt.calls, ...attempt.reused]);
    return { attempt, calls: own, story: preparationStory(attempt, own) };
  });
}

/** Later than everything recorded so far, also within one millisecond. */
const pause = () => new Promise((resolve) => setTimeout(resolve, 5));

beforeEach(() => {
  db = createTutoringDb();
  silenceLogs("error", "warn");
});

test("a preparation is told with what each step got and gave", async () => {
  await usePreparation(1);
  const [{ attempt, calls, story }] = record() as [
    ReturnType<typeof record>[number],
  ];

  expect(attempt).toMatchObject({ number: 1, outcome: "ready", topics: 2 });
  expect(story.steps.map(({ id, gave }) => [id, gave])).toEqual([
    [
      "outline",
      "2 lecture sections, 1 task and no solutions, 1 information section, 1 fact",
    ],
    ["number", "3 sections and 1 task in one list"],
    ["map_part", "2 draft topics"],
    ["map_join", "1 topic"],
    ["check", "1 topic"],
    ["map_tasks", "1 question without a topic"],
    ["map_gaps", "1 new topic"],
    ["save", "2 topics"],
  ]);
  const told = (id: string) =>
    story.steps
      .find((step) => step.id === id)!
      .calls.map(({ about, gave }) => `${about} → ${gave}`);
  expect(told("outline")).toEqual([
    "Script, p. 1–2 → 2 sections, no tasks, no facts",
    "Script, p. 30 → 1 section, no tasks, 1 fact",
    "Exam 2025, p. 1 → no sections, 1 task, no facts",
  ]);
  expect(told("map_part")).toEqual(["Script, p. 2–3, 30–31 → 2 draft topics"]);
  expect(told("map_tasks")).toEqual([
    "1 task or solution from Exam 2025 → 2 questions and solutions, 1 without a topic",
  ]);
  // Every call of the run has a step, so a new task can't go unexplained.
  expect(story.steps.flatMap((step) => step.calls)).toHaveLength(calls.length);
});

test("the diagram names only what is there", async () => {
  await usePreparation(1);
  const { story } = record()[0]!;
  const known = [...story.steps, ...story.places].map(({ id }) => id);
  for (const { from, to } of story.flows) {
    expect(known).toContain(from);
    expect(known).toContain(to);
  }
  const spots = [...story.steps, ...story.places].map(({ at }) => at.join());
  expect(new Set(spots).size).toBe(spots.length);
  expect(diagramText(story)).toContain(
    'number -->|"1 information section"| nowhere',
  );
});

test("ids in a call get their names from what it was sent", async () => {
  await usePreparation(1);
  const { calls } = record()[0]!;
  const names = (task: string) =>
    namesSent(calls.find((call) => call.task === task)!);
  expect(names("map_part")).toEqual({ S2: "Mean (x)", S3: "Variance" });
  expect(names("map_join")).toEqual({ a1: "Mean", a2: "Variance" });
  expect(names("map_tasks")).toMatchObject({
    t1: "Mean and variance",
    "T1.2": "Find a path",
  });
  expect(names("map_gaps")).toMatchObject({
    t1: "Mean and variance",
    "T1.2": "Find a path",
    "T1.1": "Compute the variance",
  });
});

test("a topic can be followed back to its calls", async () => {
  await usePreparation(1);
  const { calls } = record()[0]!;
  const id = (task: string, at = 0) =>
    calls.filter((call) => call.task === task)[at]!.id;
  const map = parseMapText(fileOf(db, "toc.md")!);
  const { topics } = map;
  const outline = outlineSchema.parse(JSON.parse(fileOf(db, "outline.json")!));

  expect(topicOrigin(topics[0]!, topics, outline, calls)).toEqual({
    listedBy: { S2: id("outline"), S3: id("outline", 1) },
    drafts: [
      { call: id("map_part"), key: "a1", title: "Mean", sections: ["S2"] },
      { call: id("map_part"), key: "a2", title: "Variance", sections: ["S3"] },
    ],
    joins: [
      {
        call: id("map_join"),
        merged: [
          { key: "a1", title: "Mean" },
          { key: "a2", title: "Variance" },
        ],
        weight: "high",
        undone: false,
      },
    ],
    placedBy: { "T1.1": id("map_tasks") },
    madeBy: null,
  });
  // Beside its Material, each section and question has the topic it went to.
  const beside = topicsByMaterial(outline, map);
  expect(
    beside.map(({ name, entries }) => [
      name,
      entries.map((line) => [line.entry.id, line.topics.map((t) => t.id)]),
    ]),
  ).toEqual([
    [
      "Script",
      [
        ["S1", []],
        ["S2", ["t1"]],
        ["S3", ["t1"]],
      ],
    ],
    ["Exam 2025", [["T1", ["t1", "t2"]]]],
  ]);

  expect(topicOrigin(topics[1]!, topics, outline, calls)).toMatchObject({
    drafts: [],
    placedBy: { "T1.2": id("map_gaps") },
    madeBy: id("map_gaps"),
  });
});

test("a later attempt shows the answers it used again", async () => {
  await usePreparation(1, { map_join: [{}, {}] });
  await pause();
  await usePreparation(2);
  const [first, second] = record();

  expect(first!.attempt).toMatchObject({ outcome: "failed", topics: null });
  expect(first!.story.steps.find(({ id }) => id === "map_join")).toMatchObject({
    gave: null,
    calls: [{ gave: "nothing usable" }, { gave: "nothing usable" }],
  });
  expect(second!.attempt.calls).toHaveLength(3);
  expect(second!.attempt.reused).toHaveLength(4);
  const lists = second!.story.steps[0]!;
  expect(lists.gave).toContain("2 lecture sections");
  expect(lists.calls.map(({ reused }) => reused)).toEqual([true, true, true]);
});

test("lists kept before calls were noted with them come from the attempt before", async () => {
  await usePreparation(1);
  for (const file of db.tables.course_files) {
    if (!String(file.name).startsWith("answers/")) continue;
    file.content = JSON.stringify(JSON.parse(String(file.content)).output);
  }
  await pause();
  await usePreparation(2);
  expect(record()[1]!.attempt.reused).toHaveLength(3);

  // The app didn't record at all that it used them.
  db.tables.events = db.tables.events.filter(
    ({ type }) => type !== "answer_reused",
  );
  const [, second] = record();
  expect(second!.attempt.reused).toHaveLength(3);
  expect(second!.story.steps[0]!.calls).toHaveLength(3);
});

test("a list of a Material that was removed since doesn't count", async () => {
  await usePreparation(1);
  const { attempt, calls } = record()[0]!;
  const story = preparationStory(
    {
      ...attempt,
      materials: ["Exam 2025"],
      calls: [],
      reused: calls.map(({ id }) => id),
    },
    calls,
  );
  expect(story.steps[0]).toMatchObject({
    gave: "no lecture sections, 1 task and no solutions, no information sections, no facts",
    calls: [{ about: "Exam 2025, p. 1" }],
  });
});

test("what was cleared from the record is not told as nothing", async () => {
  await usePreparation(1);
  const { attempt, calls } = record()[0]!;
  const reused = calls.filter(({ task }) => task === "outline");
  const story = preparationStory(
    { ...attempt, reused: reused.map(({ id }) => id) },
    calls.map((call) =>
      reused.includes(call) ? { ...call, sent: "", answer: null } : call,
    ),
  );
  const [lists, number] = story.steps;
  expect(lists!.gave).toBe("done, but the record doesn't hold what came out");
  expect(lists!.calls[0]).toMatchObject({ about: "no longer in the record" });
  expect(number!.gave).toBe(lists!.gave);
  expect(diagramText(story)).toContain(
    'number -->|"lecture sections"| map_part',
  );
});
