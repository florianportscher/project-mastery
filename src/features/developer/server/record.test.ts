// @vitest-environment node
import { expect, test, vi } from "vitest";
import { fakeSupabase } from "@/lib/supabase/testing";

const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";
const MATERIAL = "aaaaaaaa-0000-4000-8000-000000000001";
const DELETED = "aaaaaaaa-0000-4000-8000-000000000002";

const call = (id: string, runId: string, at: string) => ({
  id,
  run_id: runId,
  course_id: runId === MATERIAL ? COURSE : null,
  task: "ingest",
  model_id: "meta/muse-ember-1.1",
  cost_usd: "0.5",
  gateway_cost_usd: null,
  failure: null,
  created_at: at,
});
const event = (id: string, runId: string | null, type: string, at: string) => ({
  id,
  run_id: runId,
  course_id: COURSE,
  type,
  data: {},
  created_at: at,
});

const db = fakeSupabase({
  tables: {
    courses: [{ id: COURSE, name: "Statistics" }],
    materials: [{ id: MATERIAL, name: "Lecture 1", course_id: COURSE }],
    ai_usage: [
      call("c1", MATERIAL, "2026-12-29T10:00:01.5+00:00"),
      call("c2", DELETED, "2026-12-28T10:00:00+00:00"),
    ],
    events: [
      event("e1", null, "course_created", "2026-12-29T09:00:00+00:00"),
      event("e2", MATERIAL, "parse_started", "2026-12-29T10:00:01.25+00:00"),
      event("e3", MATERIAL, "parse_finished", "2026-12-29T10:00:03+00:00"),
    ],
    ai_call_contents: [],
    course_files: [],
    chunks: [],
  },
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));

const { getCall, getConversation, getOverview, getRun, getRunTopics } =
  await import("./record");

test("the overview lists runs by their latest activity, deleted ones too", async () => {
  const { runs, events, courseNames } = await getOverview();

  expect(
    runs.map(({ name, courseName, calls, lastAt }) => ({
      name,
      courseName,
      calls: calls.length,
      lastAt,
    })),
  ).toEqual([
    {
      name: "Lecture 1",
      courseName: "Statistics",
      calls: 1,
      lastAt: "2026-12-29T10:00:03+00:00",
    },
    {
      name: null,
      courseName: null,
      calls: 1,
      lastAt: "2026-12-28T10:00:00+00:00",
    },
  ]);
  expect(events.map((e) => e.id)).toEqual(["e3", "e2", "e1"]);
  expect(courseNames).toEqual({ [COURSE]: "Statistics" });
});

test("a run without calls stays listed after many later events", async () => {
  const late = Array.from({ length: 250 }, (_, i) =>
    event(`late${i}`, null, "material_opened", "2026-12-30T10:00:00+00:00"),
  );
  const run = "aaaaaaaa-0000-4000-8000-000000000003";
  const early = event("f1", run, "parse_failed", "2026-12-27T10:00:00+00:00");
  db.tables.events.push(early, ...late);

  const { runs, events } = await getOverview();
  db.tables.events.splice(-251);

  expect(events).toHaveLength(200);
  expect(runs.map(({ id }) => id)).toContain(run);
});

test("a run mixes its calls and events in the order they happened", async () => {
  const run = await getRun(MATERIAL);
  expect(run).toMatchObject({ name: "Lecture 1", materialId: MATERIAL });
  expect(
    run?.timeline.map((e) => (e.kind === "call" ? e.call.id : e.event.id)),
  ).toEqual(["e2", "c1", "e3"]);
});

test("a deleted Material's run still shows what its calls cost", async () => {
  const run = await getRun(DELETED);
  expect(run).toMatchObject({ name: null, materialId: null });
  expect(run?.timeline).toHaveLength(1);
});

test("an unknown or malformed id gives nothing", async () => {
  const unknown = "aaaaaaaa-0000-4000-8000-00000000000f";
  expect(await getRun(unknown)).toBeNull();
  expect(await getRun("x")).toBeNull();
  expect(await getCall(unknown)).toBeNull();
  expect(await getCall("x")).toBeNull();
  expect(await getConversation(unknown)).toBeNull();
});

test("a call whose contents were deleted is still there", async () => {
  db.tables.ai_usage.push(
    call(
      "aaaaaaaa-0000-4000-8000-0000000000c1",
      DELETED,
      "2026-12-28T10:00:00Z",
    ),
  );
  expect(await getCall("aaaaaaaa-0000-4000-8000-0000000000c1")).toMatchObject({
    call: { costUsd: 0.5 },
    contents: null,
  });
});

test("a run shows one preparation, the last unless another is asked for", async () => {
  const PREPARED = "aaaaaaaa-c000-4000-8000-000000000009";
  const own = (row: Record<string, unknown>, data: object = {}) => ({
    ...row,
    run_kind: "prepare",
    course_id: PREPARED,
    ...("type" in row && { data }),
  });
  const started = { materials: ["Lecture 1"] };
  db.tables.courses.push({ id: PREPARED, name: "Algebra" });
  db.tables.ai_usage.push(
    own({
      ...call("p1", PREPARED, "2026-12-20T10:01:00Z"),
      task: "find_parts",
    }),
    own({
      ...call("p0", PREPARED, "2026-12-20T10:59:00Z"),
      task: "find_parts",
    }),
    own({
      ...call("p2", PREPARED, "2026-12-20T11:01:00Z"),
      task: "cut_topics",
    }),
  );
  db.tables.events.push(
    own(
      event("s1", PREPARED, "preparation_started", "2026-12-20T10:00:00Z"),
      started,
    ),
    own(event("f1", PREPARED, "preparation_failed", "2026-12-20T10:02:00Z"), {
      reason: "budget",
    }),
    own(
      event("s2", PREPARED, "preparation_started", "2026-12-20T11:00:00Z"),
      started,
    ),
    own(event("r2", PREPARED, "answer_reused", "2026-12-20T11:00:30Z"), {
      task: "find_parts",
      call: "p1",
    }),
    own(event("f2", PREPARED, "preparation_finished", "2026-12-20T11:02:00Z"), {
      topics: 3,
    }),
  );
  const ids = (run: Awaited<ReturnType<typeof getRun>>) =>
    run?.timeline.map((e) => (e.kind === "call" ? e.call.id : e.event.id));

  const last = await getRun(PREPARED);
  expect(last).toMatchObject({
    name: "Algebra",
    attempt: { number: 2, outcome: "ready", topics: 3 },
    calls: { p1: { task: "find_parts" }, p2: { task: "cut_topics" } },
  });
  // The work on a Material that came before it belongs to it.
  expect(ids(last)).toEqual(["p0", "s2", "p2", "f2"]);
  const first = await getRun(PREPARED, 1);
  expect(first?.attempt).toMatchObject({ outcome: "failed", reason: "budget" });
  expect(ids(first)).toEqual(["s1", "p1", "f1"]);
  expect(first?.attempts).toHaveLength(2);

  const { runs } = await getOverview();
  expect(runs.find(({ id }) => id === PREPARED)?.preparations).toBe(2);

  // Finished, but its topics were cleared since, or are of an old form.
  expect(last?.hasTopics).toBe(false);
  const file = { course_id: PREPARED, name: "map.json", content: "{}" };
  db.tables.course_files.push(file);
  expect((await getRun(PREPARED))?.hasTopics).toBe(false);
  expect(await getRunTopics(PREPARED)).toBeNull();
  file.content = JSON.stringify({
    documents: [{ id: "D1", materialId: MATERIAL, name: "Lecture 1" }],
    parts: [],
    topics: [],
    questions: [],
    announced: [],
    calls: {},
  });
  expect((await getRun(PREPARED))?.hasTopics).toBe(true);
  expect(await getRunTopics(PREPARED)).toMatchObject({
    courseName: "Algebra",
    materials: [{ name: "Lecture 1" }],
  });
});

test("a preparation of an earlier version shows only what happened", async () => {
  const OLD = "aaaaaaaa-c000-4000-8000-000000000008";
  const own = { run_kind: "prepare", course_id: OLD };
  db.tables.ai_usage.push({
    ...call("o1", OLD, "2026-12-20T10:01:00Z"),
    ...own,
    task: "map_part",
  });
  db.tables.events.push({
    ...event("o0", OLD, "preparation_started", "2026-12-20T10:00:00Z"),
    ...own,
    data: { materials: ["Lecture 1"] },
  });
  const run = await getRun(OLD);
  expect(run?.story).toBeNull();
  expect(run?.timeline).toHaveLength(2);
});

test("a topic's run has its story and its conversations, also for a later call", async () => {
  const TOPIC = "aaaaaaaa-5000-4000-8000-000000000001";
  const id = (last: number) => `bbbbbbbb-0000-4000-8000-00000000000${last}`;
  const row = (last: number, second: number, task = "chapter_plan") => ({
    ...call(id(last), TOPIC, `2026-12-31T10:00:0${second}Z`),
    finished_at: `2026-12-31T10:00:0${second + 1}Z`,
    run_kind: "topic",
    course_id: COURSE,
    task,
  });
  const ask = { role: "user", content: "Plan it." };
  const said = (text: string) => [{ type: "text", text }];
  db.tables.ai_usage.push(row(1, 1), row(2, 3), row(3, 5, "solve"));
  db.tables.events.push({
    ...event("t1", TOPIC, "try_skipped", "2026-12-31T10:00:00Z"),
    run_kind: "topic",
  });
  db.tables.ai_call_contents.push(
    {
      call_id: id(1),
      request: { messages: [ask] },
      response: { steps: [{ content: said("A plan") }] },
    },
    {
      call_id: id(2),
      request: {
        messages: [
          ask,
          { role: "assistant", content: said("A plan") },
          { role: "user", content: "Shorter." },
        ],
      },
      response: { steps: [{ content: said("Plan") }] },
    },
  );

  const run = await getRun(TOPIC);
  expect(run?.conversations.map(({ calls }) => calls)).toEqual([
    [id(1), id(2)],
    [id(3)],
  ]);
  expect(run?.story?.steps.map(({ title }) => title)).toContain(
    "Plan the chapter",
  );

  const conversation = await getConversation(id(2));
  expect(conversation).toMatchObject({
    text: { title: "Plan the chapter" },
    calls: [
      { call: { id: id(1) }, after: null },
      { call: { id: id(2) }, after: id(1), known: 2 },
    ],
  });
  // Its contents were deleted, and it is still there.
  expect(await getConversation(id(3))).toMatchObject({
    calls: [{ call: { id: id(3) }, contents: null }],
  });
});
