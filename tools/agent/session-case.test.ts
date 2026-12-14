import { describe, expect, it } from "vitest";
import type { ArchivedCall } from "./archive-bundle";
import { sessionFlagPlan, sessionCaseOf, CASE_ID } from "./archive-runs";
import { nextCaseId } from "./archive-bundle";
import { sessionBundle, type SessionSnapshot } from "./session-bundle";
import { fetchSessionSnapshot } from "./session-fetch";
import {
  cardsSession,
  scanSession,
  showSession,
  traceSession,
} from "./session-view";
import type { Raw } from "./inspect";

const snapshot: SessionSnapshot = {
  course: { id: "c1", name: "Algebra" },
  session: {
    id: "s1",
    startedOn: "2026-12-14",
    startedAt: "2026-12-14T09:00:00Z",
    finishedAt: "2026-12-14T10:00:00Z",
    selfRating: null,
    rating: 2,
    ratingNote: "too long",
    question: null,
  },
  chapter: {
    id: "ch1",
    status: "unchecked",
    version: 1,
    text: "Eigenvalues stretch.",
    previousText: null,
    question: null,
    reply: null,
    kcIds: ["k1"],
  },
  kcs: [{ id: "k1", name: "Eigenvalue" }],
  tasks: [
    {
      id: "t1aaaaaa",
      kind: "new",
      earlier: false,
      statement: "Find the eigenvalues.",
      choices: null,
      correctChoice: null,
      steps: null,
      solution: "2 and 3",
      finalAnswers: [],
      kcIds: ["k1"],
      createdAt: "2026-12-14T09:20:00Z",
    },
    {
      id: "t2bbbbbb",
      kind: "quick",
      earlier: false,
      statement: "Is it a scalar?",
      choices: ["yes", "no"],
      correctChoice: 1,
      steps: null,
      solution: null,
      finalAnswers: null,
      kcIds: ["k1"],
      createdAt: "2026-12-14T09:01:00Z",
    },
  ],
  answers: [
    {
      id: "a1cccccc",
      taskId: "t1aaaaaa",
      choice: null,
      text: "2",
      read: null,
      photos: 1,
      help: null,
      judgement: null,
      correction: null,
      correctedJudgement: null,
      createdAt: "2026-12-14T09:30:00Z",
    },
  ],
  results: [],
};

const raw = (id: string, startTime: string, metadata: object): Raw =>
  ({ id, startTime, name: "chapter", metadata }) as unknown as Raw;

describe("sessionBundle", () => {
  const bundle = sessionBundle({
    caseId: "2026-12-14-session-1",
    note: null,
    archivedAt: "2026-12-14T11:00:00Z",
    snapshot,
    materials: [],
    observations: [
      raw("o2", "2026-12-14T09:10:00Z", { chapterId: "ch1" }),
      raw("o1", "2026-12-14T09:00:30Z", { sessionId: "s1" }),
      raw("o3", "2026-12-14T09:31:00Z", { taskId: "t1aaaaaa" }),
      raw("o4", "2026-12-14T09:10:00Z", { sessionId: "other" }),
    ],
  });

  it("keeps the calls of the session, its chapter and its tasks, oldest first", () => {
    expect(bundle.calls.map((c) => c.id)).toEqual(["o1", "o2", "o3"]);
  });

  it("labels the case a session of the Course", () => {
    expect(bundle.manifest).toMatchObject({
      kind: "session",
      session: { id: "s1" },
      course: { id: "c1", name: "Algebra" },
      run: { finishedAt: "2026-12-14T10:00:00.000Z" },
    });
  });
});

describe("case ids and flags", () => {
  it("numbers sessions apart from map builds", () => {
    expect(nextCaseId(["2026-12-14-map-3"], "2026-12-14", "session")).toBe(
      "2026-12-14-session-1",
    );
    expect(CASE_ID.test("2026-12-14-session-1")).toBe(true);
  });

  it("archives a flagged session once and finds its case", () => {
    const flag = { id: "f", course_id: "c1", session_id: "s1", note: "x" };
    const kept = {
      caseId: "2026-12-14-session-1",
      kind: "session" as const,
      courseId: "c1",
      sessionId: "s1",
      startedAt: null,
      finishedAt: null,
    };
    expect(sessionFlagPlan([flag, flag], []).toArchive).toEqual(["s1"]);
    expect(sessionFlagPlan([flag], [kept]).toArchive).toEqual([]);
    expect(sessionCaseOf(flag, [kept])).toBe(kept.caseId);
  });
});

describe("fetchSessionSnapshot", () => {
  it("reads the session and counts photos instead of keeping them", async () => {
    const tables: Record<string, unknown[]> = {
      sessions: [
        {
          id: "00000000-0000-0000-0000-000000000001",
          course_id: "c1",
          chapter_id: null,
          started_on: "2026-12-14",
          started_at: "2026-12-14T09:00:00Z",
          finished_at: null,
          self_rating: null,
          rating: null,
          rating_note: null,
          question: null,
        },
      ],
      courses: [{ id: "c1", name: "Algebra" }],
      tasks: [
        {
          id: "t1",
          kind: "own",
          earlier: false,
          statement: "x",
          created_at: "t",
        },
      ],
      task_kcs: [{ task_id: "t1", kc_id: "k1" }],
      answers: [
        {
          id: "a1",
          task_id: "t1",
          photos: ["p/1.jpg", "p/2.jpg"],
          created_at: "t",
        },
      ],
      results: [],
      kcs: [{ id: "k1", name: "Eigenvalue" }],
    };
    const snap = await fetchSessionSnapshot(
      "00000000-0000-0000-0000-000000000001",
      async <T>(query: string) => (tables[query.split("?")[0]!] ?? []) as T[],
    );
    expect(snap.answers[0]!.photos).toBe(2);
    expect(JSON.stringify(snap)).not.toContain("1.jpg");
    expect(snap.tasks[0]!.kcIds).toEqual(["k1"]);
  });
});

describe("reading a session case", () => {
  const calls = [
    {
      id: "o1xxxxxx",
      traceName: "chapter",
      level: "ERROR",
      statusMessage: "boom",
      startTime: "2026-12-14T09:05:00Z",
      endTime: null,
      model: "m",
      cost: 0.01,
      output: "x",
    },
  ] as unknown as ArchivedCall[];

  it("scan names what looks wrong", () => {
    const lines = scanSession(snapshot, calls).join("\n");
    expect(lines).toContain("chapter ch1 is unchecked");
    expect(lines).toContain("call o1xxxxxx chapter");
    expect(lines).toContain("task t2bbbbbb (quick) was never answered");
    expect(lines).toContain("rated 2/5: too long");
  });

  it("show prints the chapter, the tasks and their answers", () => {
    const text = showSession(snapshot, calls);
    expect(text).toContain("Eigenvalues stretch.");
    expect(text).toContain("1 photo(s)");
  });

  it("trace lists events in time order", () => {
    const lines = traceSession(snapshot, calls, false).split("\n");
    expect(lines[0]).toContain("session started");
    expect(lines.at(-3)).toContain("session finished");
  });

  it("cards hold no solution and no right choice", () => {
    const text = cardsSession(snapshot);
    expect(text).toContain("Find the eigenvalues.");
    expect(text).not.toContain("2 and 3");
  });
});
