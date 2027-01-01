// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  changeFile,
  COURSE,
  createTutoringDb,
  fileOf,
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
  changeTopics,
  confirmPlan,
  followDeletion,
  followReading,
  openBriefing,
  prepareCourse,
  retryReply,
  sendMessage,
  waitForFiles,
} = await import("./actions");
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
  const actions = [
    prepareCourse,
    openBriefing,
    retryReply,
    confirmPlan,
    waitForFiles,
    followDeletion,
    ({ courseId: id }: { courseId: string }) =>
      changeTopics({ courseId: id, partId: "P1", wish: "Split it" }),
    ({ courseId }: { courseId: string }) => followReading(courseId, SCRIPT),
  ];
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

describe("the start by itself", () => {
  const preparationOf = async () => (await getStudyState(COURSE)).preparation;

  test("comes a minute after the last Material was read", async () => {
    const [script, exam] = db.tables.materials;
    exam!.parse_status = "queued";
    expect(await preparationOf()).toEqual({
      status: "none",
      startsAt: null,
      isWaiting: true,
      hasTopics: false,
    });
    const read = new Date().toISOString();
    Object.assign(script!, { heartbeat_at: LONG_AGO });
    Object.assign(exam!, { parse_status: "parsed", heartbeat_at: read });
    expect(await preparationOf()).toEqual({
      status: "none",
      startsAt: new Date(Date.parse(read) + 60_000).toISOString(),
      hasTopics: false,
    });
    // Nothing started it, such as in a Course from before: then it is a button.
    exam!.heartbeat_at = LONG_AGO;
    expect(await preparationOf()).toEqual({
      status: "none",
      startsAt: null,
      hasTopics: false,
    });
  });

  test("waits when more files are coming, until one of them is read", async () => {
    expect(await waitForFiles(input)).toMatchObject({ ok: true });
    expect(await preparationOf()).toEqual({
      status: "none",
      startsAt: null,
      hasTopics: false,
    });
    await waitForFiles(input);
    expect(db.tables.preparations).toHaveLength(1);

    db.tables.materials.push({
      ...db.tables.materials[0]!,
      id: "new",
      heartbeat_at: new Date(Date.now() + 5_000).toISOString(),
    });
    expect(await preparationOf()).toMatchObject({
      startsAt: expect.any(String),
    });
  });

  test("waits while files are on their way, and only then", async () => {
    const read = new Date(Date.now() - 1_000).toISOString();
    for (const row of db.tables.materials) {
      Object.assign(row, { parse_status: "parsed", heartbeat_at: read });
    }
    await waitForFiles({ ...input, isUploading: true });
    expect(await preparationOf()).toEqual({
      status: "none",
      startsAt: null,
      isWaiting: true,
      hasTopics: false,
    });
    // The page said nothing any more: the upload has failed or broken off.
    const last = new Date(Date.now() - 50_000).toISOString();
    db.tables.preparations[0]!.heartbeat_at = last;
    for (const row of db.tables.materials) row.heartbeat_at = LONG_AGO;
    expect(await preparationOf()).toEqual({
      status: "none",
      startsAt: new Date(Date.parse(last) + 105_000).toISOString(),
      hasTopics: false,
    });
  });

  test("a preparation that runs or is ready goes on", async () => {
    await prepareCourse(input);
    await waitForFiles(input);
    expect(await preparationOf()).toMatchObject({ status: "running" });
    db.tables.preparations = [];
    seedPrepared(db);
    await waitForFiles(input);
    expect(db.tables.preparations[0]!.status).toBe("ready");
  });

  test("goes with a Material of the Course, and its failure stops nothing", async () => {
    expect(await followReading(COURSE, SCRIPT)).toMatchObject({ ok: true });
    expect(started()).toEqual([[COURSE, SCRIPT]]);
    expect(
      await followReading(COURSE, "aaaaaaaa-0000-4000-8000-00000000000f"),
    ).toMatchObject({ ok: false });
    startWorkflow.mockRejectedValue(new Error("down"));
    expect(await followReading(COURSE, SCRIPT)).toMatchObject({ ok: true });
  });
});

test("a prepared Course is prepared again only when its files can't be read", async () => {
  seedPrepared(db);
  await prepareCourse(input);
  expect(started()).toEqual([]);

  const map = db.tables.course_files.find(({ name }) => name === "map.json")!;
  map.content = '{"topics": [{"sections": "as another version"}]}';
  expect(await getStudyState(COURSE)).toMatchObject({
    preparation: { status: "failed" },
  });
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
    expect(opening).toContain("P2 Exam 2025, 10 points");
    expect(opening).toContain("## Script");
    expect(opening).toContain("t1 Mean (asked in: P2 100% of its points)");
    expect(opening).toMatch(/t2 Variance\\n/);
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
        keptParts: ["P2"],
        keptSince: LONG_AGO,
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
      sections: [
        {
          title: "Script",
          topics: [
            {
              title: "Mean",
              asked: { exams: 1, ofExams: 1 },
              foundation: { topics: 1, asked: { exams: 0, ofExams: 1 } },
              mode: "in depth",
            },
            { title: "Variance", asked: { exams: 0 }, mode: "left out" },
          ],
        },
      ],
      uncovered: 0,
    });

    // Changing it goes on in the same conversation, which hears what is out.
    changeFile(db, "plan.json", { notRelevant: ["P2"] });
    await openBriefing(input);
    expect(db.tables.sessions).toHaveLength(1);
    const reopened = await getStudyState(COURSE);
    expect(reopened.plan).toMatchObject({
      confirmed: false,
      notRelevant: ["Exam 2025"],
    });
    // What counts may change now.
    expect(reopened.sections[0]?.topics[0]?.asked).toBeNull();
    expect(session()).toMatchObject({ turn: 2, working: true, chat: [] });
    expect(JSON.stringify(session().messages)).toMatch(
      /wants to change the plan.*unless they say otherwise: P2 Exam 2025/,
    );
  });

  test("names Materials that came after the preparation", async () => {
    db.tables.materials.push({
      ...db.tables.materials[0]!,
      id: "new",
      name: "Slides 9",
    });
    expect((await getStudyState(COURSE)).changes).toEqual({
      added: ["Slides 9"],
      deleted: [],
      unreadable: [],
    });
  });
});

describe("topics that are there", () => {
  const change = { ...input, partId: "P1", wish: " Split it " };
  const late = (over: object = {}) =>
    db.tables.materials.push({
      ...db.tables.materials[0]!,
      id: "new",
      name: "Slides 9",
      heartbeat_at: new Date().toISOString(),
      ...over,
    });
  beforeEach(() => seedPrepared(db));

  test("can be used while a late file is taken in", async () => {
    late({ parse_status: "queued" });
    expect(await getStudyState(COURSE)).toMatchObject({
      preparation: { status: "none", isWaiting: true, hasTopics: true },
      sections: [{ topics: [{ id: "t1" }, { id: "t2" }] }],
    });
    db.tables.materials.at(-1)!.parse_status = "parsed";
    expect((await getStudyState(COURSE)).preparation).toMatchObject({
      startsAt: expect.any(String),
      hasTopics: true,
    });
    await prepareCourse(input);
    expect(started()).toEqual([[COURSE, 2]]);
    expect(await getStudyState(COURSE)).toMatchObject({
      preparation: { status: "running", hasTopics: true },
      sections: [{ topics: [{ id: "t1" }, { id: "t2" }] }],
    });
  });

  test("wait with the late file when the Student says so", async () => {
    late();
    await waitForFiles(input);
    expect(await getStudyState(COURSE)).toMatchObject({
      preparation: { status: "none", startsAt: null, hasTopics: true },
      changes: { added: ["Slides 9"], deleted: [], unreadable: [] },
    });
  });

  test("are updated after a file was deleted", async () => {
    db.tables.preparations[0]!.heartbeat_at = LONG_AGO;
    db.tables.materials.pop();
    expect(await followDeletion(input)).toMatchObject({ ok: true });
    expect(started()).toEqual([[COURSE, null]]);
    const { preparation, changes } = await getStudyState(COURSE);
    expect(changes).toEqual({
      added: [],
      deleted: ["Exam 2025"],
      unreadable: [],
    });
    expect(preparation).toMatchObject({ startsAt: expect.any(String) });
  });

  test("don't wait for a file that could not be read", async () => {
    late({ parse_status: "failed" });
    expect(await getStudyState(COURSE)).toMatchObject({
      preparation: { status: "ready" },
      changes: { added: [], deleted: [], unreadable: ["Slides 9"] },
    });
    await prepareCourse(input);
    expect(startWorkflow).not.toHaveBeenCalled();
  });

  test("an old version counts as there until the new one is used", async () => {
    late({ replaces_id: SCRIPT, name: "Script", parse_status: "queued" });
    expect((await getStudyState(COURSE)).changes).toEqual({
      added: ["Script (new version)"],
      deleted: [],
      unreadable: [],
    });
  });

  test("change as the Student wishes, once at a time", async () => {
    expect(await changeTopics({ ...change, wish: " " })).toMatchObject({
      ok: false,
      message: "Say what should change.",
    });
    expect(await changeTopics({ ...change, partId: "P7" })).toMatchObject({
      ok: false,
    });
    const [first, second] = await Promise.all([
      changeTopics(change),
      changeTopics(change),
    ]);
    expect([first.ok, second.ok].toSorted()).toEqual([false, true]);
    expect(started()).toEqual([[COURSE, 2, { part: "P1", wish: "Split it" }]]);
    expect(db.tables.events).toEqual([
      expect.objectContaining({
        type: "topics_change_requested",
        data: { part: "P1", wish: "Split it" },
      }),
    ]);
  });

  test("a change that can't start leaves them as they are", async () => {
    startWorkflow.mockRejectedValue(new Error("down"));
    await changeTopics(change);
    expect((await getStudyState(COURSE)).preparation).toEqual({
      status: "ready",
      hasTopics: true,
      failure: "The topics could not be changed. Try again.",
    });
    db.tables.preparations[0]!.heartbeat_at = LONG_AGO;
    expect((await getStudyState(COURSE)).preparation).toEqual({
      status: "ready",
      hasTopics: true,
    });
  });

  test("the tutor hears of changed topics when the plan is changed", async () => {
    await openBriefing(input);
    Object.assign(session(), { working: false });
    await openBriefing(input);
    const last = () =>
      String(
        (session().messages as Array<{ content: string }>).at(-1)!.content,
      );
    expect(last()).not.toContain("t2 Variance");

    const file = db.tables.course_files.find(
      ({ name }) => name === "map.json",
    )!;
    file.content = String(file.content).replace('"Variance"', '"Spread"');
    Object.assign(session(), { working: false });
    await openBriefing(input);
    expect(last()).toContain("t2 Spread");
  });
});
