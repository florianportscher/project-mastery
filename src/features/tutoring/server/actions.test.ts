// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  COURSE,
  createTutoringDb,
  fileOf,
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

const { confirmPlan, openBriefing, prepareCourse, retryReply, sendMessage } =
  await import("./actions");
const { getStudyState } = await import("./study");

const input = { courseId: COURSE };
const started = () => startWorkflow.mock.calls.map(([, args]) => args);
const session = () => db.tables.sessions[0]!;
const LONG_AGO = "2026-01-01T00:00:00.000Z";

beforeEach(() => {
  signedIn = STUDENT;
  db = createTutoringDb({ owner: STUDENT });
  startWorkflow.mockReset().mockResolvedValue({});
  silenceLogs("error");
});

test("nothing works signed out or for another Student's Course", async () => {
  signedIn = null;
  const actions = [prepareCourse, openBriefing, retryReply, confirmPlan];
  for (const action of actions) {
    expect(await action(input)).toMatchObject({ ok: false });
  }
  expect(await sendMessage({ ...input, text: "Hi" })).toMatchObject({
    ok: false,
  });
  signedIn = STUDENT;
  db.tables.courses[0]!.owner = "someone else";
  for (const action of actions) {
    expect(await action(input)).toMatchObject({ ok: false });
  }
  expect(startWorkflow).not.toHaveBeenCalled();
  expect(db.tables.preparations).toEqual([]);
});

describe("prepareCourse", () => {
  test("two presses start one preparation", async () => {
    const results = await Promise.all([
      prepareCourse(input),
      prepareCourse(input),
    ]);
    expect(results).toEqual([
      { ok: true, data: undefined },
      { ok: true, data: undefined },
    ]);
    expect(started()).toEqual([[COURSE, 1]]);
    expect(await getStudyState(COURSE)).toMatchObject({
      preparation: { status: "running" },
    });
  });

  test("waits for Materials that are still read, and needs one that is", async () => {
    db.tables.materials[0]!.parse_status = "queued";
    expect(await prepareCourse(input)).toMatchObject({
      message: "Wait until all materials are read.",
    });
    db.tables.materials.length = 0;
    expect(await prepareCourse(input)).toMatchObject({
      message: "Upload your materials first.",
    });
    expect(startWorkflow).not.toHaveBeenCalled();
  });

  test("a failed or dead one starts again, a ready one doesn't", async () => {
    await prepareCourse(input);
    const row = db.tables.preparations[0]!;
    row.heartbeat_at = LONG_AGO;
    expect(await getStudyState(COURSE)).toMatchObject({
      preparation: { status: "failed" },
    });
    await prepareCourse(input);
    row.status = "failed";
    await prepareCourse(input);
    seedPrepared(db);
    db.tables.preparations.pop();
    row.status = "ready";
    await prepareCourse(input);
    expect(started()).toEqual([
      [COURSE, 1],
      [COURSE, 2],
      [COURSE, 3],
    ]);
  });

  test("one that cannot start shows as failed", async () => {
    startWorkflow.mockRejectedValue(new Error("down"));
    await prepareCourse(input);
    expect(await getStudyState(COURSE)).toMatchObject({
      preparation: {
        status: "failed",
        failure: "The preparation could not start. Try again.",
      },
    });
  });
});

test("a prepared Course is prepared again only when its files can't be read", async () => {
  seedPrepared(db);
  await prepareCourse(input);
  expect(started()).toEqual([]);

  const outline = db.tables.course_files.find(
    ({ name }) => name === "outline.json",
  )!;
  outline.content = '{"entries": [{"parts": "(a) 2: as an older version"}]}';
  await prepareCourse(input);
  expect(started()).toEqual([[COURSE, 2]]);
});

test("a cleared Course is as before, but counts its attempts on", async () => {
  seedPrepared(db);
  db.tables.course_files = [];
  db.tables.preparations[0]!.status = "cleared";
  expect(await getStudyState(COURSE)).toMatchObject({
    preparation: { status: "none" },
  });
  await prepareCourse(input);
  expect(started()).toEqual([[COURSE, 2]]);
});

describe("the briefing", () => {
  beforeEach(() => seedPrepared(db));

  test("opens once with the Course, and never tells what an old exam asks", async () => {
    await Promise.all([openBriefing(input), openBriefing(input)]);
    expect(started()).toEqual([[session().id, 1]]);
    const opening = JSON.stringify(session().messages);
    expect(opening).toContain("D2 Exam 2025 (holds old exam tasks, 10 points)");
    expect(opening).toContain(
      "t1 Mean (weight high, 100% of the old exams' points)",
    );
    // No section explains it.
    expect(opening).toContain(
      "t2 Variance (weight low, no material yet; builds on t1)",
    );
    expect(opening).not.toContain("SECRET");
  });

  test("a message waits for the reply before it", async () => {
    await openBriefing(input);
    expect(await sendMessage({ ...input, text: "Hello" })).toMatchObject({
      message: "The tutor is still replying.",
    });
    session().working = false;
    const results = await Promise.all([
      sendMessage({ ...input, text: " In March " }),
      sendMessage({ ...input, text: "In March" }),
    ]);
    expect(results.map(({ ok }) => ok).toSorted()).toEqual([false, true]);
    expect(session()).toMatchObject({
      turn: 2,
      working: true,
      chat: [{ from: "student", text: "In March" }],
    });
    expect(started()).toHaveLength(2);
    expect(await sendMessage({ ...input, text: "  " })).toMatchObject({
      message: "Write a message first.",
    });
  });

  test("a failed reply is asked for again without a second message", async () => {
    await openBriefing(input);
    Object.assign(session(), {
      working: false,
      chat: [
        { from: "student", text: "In March" },
        { from: "app", text: "The reply did not arrive." },
      ],
    });
    const messages = structuredClone(session().messages);
    await retryReply(input);
    expect(session()).toMatchObject({
      turn: 2,
      working: true,
      messages,
      chat: [{ from: "student", text: "In March" }],
    });
  });

  test("a reply that died shows as failed and can be asked for again", async () => {
    await openBriefing(input);
    session().heartbeat_at = LONG_AGO;
    expect((await getStudyState(COURSE)).briefing).toEqual({
      working: false,
      chat: [{ from: "app", text: "The reply did not arrive." }],
    });
    await retryReply(input);
    expect(started().at(-1)).toEqual([session().id, 2]);
  });

  test("a reply that cannot start shows as failed", async () => {
    startWorkflow.mockRejectedValue(new Error("down"));
    await openBriefing(input);
    expect(session()).toMatchObject({
      working: false,
      chat: [{ from: "app", text: "The reply did not arrive." }],
    });
  });

  test("a plan is confirmed only when no reply can still change it", async () => {
    await openBriefing(input);
    expect(await confirmPlan(input)).toMatchObject({
      message: "There is no plan yet.",
    });
    db.tables.course_files.push({
      course_id: COURSE,
      owner: STUDENT,
      name: "plan.json",
      content: JSON.stringify({
        examDate: "2027-03-01",
        hoursPerWeek: null,
        goal: "Pass",
        background: "",
        wishes: "",
        briefly: [],
        leftOut: ["t2"],
        known: [],
        lockedMaterialIds: [db.tables.materials[1]!.id, "deleted"],
        confirmed: false,
      }),
    });
    expect(await confirmPlan(input)).toMatchObject({ ok: false });
    // The page offers to confirm once the reply has died.
    session().heartbeat_at = LONG_AGO;
    expect(await confirmPlan(input)).toMatchObject({ ok: true });
    expect(JSON.parse(fileOf(db, "plan.json")!)).toMatchObject({
      confirmed: true,
    });
    expect(await getStudyState(COURSE)).toMatchObject({
      plan: { confirmed: true, kept: ["Exam 2025"] },
      hasOldExam: true,
      topics: [
        { title: "Mean", examShare: 100, mode: "in depth" },
        { title: "Variance", examShare: 0, mode: "left out" },
      ],
    });

    // Changing it goes on in the same conversation.
    await openBriefing(input);
    expect(db.tables.sessions).toHaveLength(1);
    expect((await getStudyState(COURSE)).plan).toMatchObject({
      confirmed: false,
    });
    expect(session()).toMatchObject({ turn: 2, working: true, chat: [] });
    expect(JSON.stringify(session().messages)).toContain(
      "wants to change the plan",
    );
  });

  test("names Materials that came after the preparation", async () => {
    db.tables.materials.push({
      ...db.tables.materials[0]!,
      id: "new",
      name: "Slides 9",
    });
    expect((await getStudyState(COURSE)).notIncluded).toEqual(["Slides 9"]);
  });
});
