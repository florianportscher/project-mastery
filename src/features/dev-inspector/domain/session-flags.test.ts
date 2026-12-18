import { describe, expect, test } from "vitest";
import type { SessionData } from "@/features/dev-inspector/domain/session-events";
import { sessionFlags } from "@/features/dev-inspector/domain/session-flags";
import type { DevCall } from "@/features/dev-inspector/types";

const base: SessionData = {
  session: {
    id: "s1",
    startedAt: "2026-12-01T10:00:00Z",
    finishedAt: null,
    rating: null,
    ratingNote: null,
    question: null,
  },
  chapter: null,
  tasks: [],
  answers: [],
  results: [],
  kcNames: new Map([["k1", "Addition"]]),
};
const task = (id: string, kind = "new"): SessionData["tasks"][number] => ({
  id,
  kind,
  earlier: false,
  statement: "Add",
  choices: null,
  correctChoice: null,
  steps: [{}],
  solution: null,
  finalAnswers: null,
  unsure: null,
  createdAt: "",
  kcIds: ["k1"],
});
const answer = (
  id: string,
  extra: Partial<SessionData["answers"][number]> = {},
): SessionData["answers"][number] => ({
  id,
  taskId: "t1",
  choice: null,
  text: "x",
  read: null,
  help: null,
  judgement: null,
  correction: null,
  correctedJudgement: null,
  createdAt: "",
  ...extra,
});
const result = (
  id: string,
  extra: Partial<SessionData["results"][number]> = {},
): SessionData["results"][number] => ({
  id,
  answerId: "a1",
  kcId: "k1",
  verdict: "right",
  disputed: false,
  mistake: null,
  change: null,
  createdAt: "",
  ...extra,
});
const chapter = (status: string): NonNullable<SessionData["chapter"]> => ({
  id: "ch",
  status,
  version: 1,
  text: "",
  question: null,
  reply: null,
  createdAt: "",
  updatedAt: "",
  kcIds: [],
});
const found = (data: SessionData, calls: DevCall[] = []) =>
  sessionFlags(data, calls).map((f) => `${f.rowId}: ${f.text}`);

describe("sessionFlags", () => {
  test("a clean session has none", () => {
    expect(
      found({
        ...base,
        tasks: [task("t1")],
        answers: [answer("a1")],
        results: [result("r1")],
      }),
    ).toEqual([]);
  });

  test("a failed or unchecked chapter", () => {
    expect(found({ ...base, chapter: chapter("failed") })).toEqual([
      "chapter-ch: The chapter is failed",
    ]);
    expect(found({ ...base, chapter: chapter("unchecked") })).toHaveLength(1);
    expect(found({ ...base, chapter: chapter("checked") })).toEqual([]);
  });

  test("a finish without a chapter, a task never answered", () => {
    expect(
      found({
        ...base,
        session: { ...base.session, finishedAt: "2026-12-01T11:00:00Z" },
        tasks: [task("t1")],
      }),
    ).toEqual([
      "finish: A session without a chapter finished",
      expect.stringContaining("never answered"),
    ]);
  });

  test("an answer without results, but not for a quick question", () => {
    const open = { ...base, tasks: [task("t1")], answers: [answer("a1")] };
    expect(found(open)).toEqual([
      expect.stringContaining("answer-a1: Task (new)"),
    ]);
    expect(found({ ...open, tasks: [task("t1", "quick")] })).toEqual([]);
  });

  test("disputed, untestable and open results", () => {
    expect(
      found({
        ...base,
        tasks: [task("t1")],
        answers: [answer("a1")],
        results: [
          result("r1", { disputed: true }),
          result("r2", { verdict: "untestable" }),
          result("r3", { verdict: "open" }),
        ],
      }),
    ).toEqual([
      expect.stringContaining("result-r1"),
      expect.stringContaining("Addition stays untestable"),
      expect.stringContaining("Addition stays open"),
    ]);
  });

  test("a correction that was not judged", () => {
    expect(
      found({
        ...base,
        tasks: [task("t1")],
        answers: [answer("a1", { correction: "no, 6" })],
        results: [result("r1")],
      }),
    ).toEqual([
      expect.stringContaining("a correction was sent and not judged"),
    ]);
  });

  test("mostly wrong results and a low rating", () => {
    expect(
      found({
        ...base,
        session: { ...base.session, rating: 2 },
        tasks: [task("t1")],
        answers: [answer("a1")],
        results: [
          result("r1", { verdict: "wrong" }),
          result("r2", { verdict: "wrong" }),
          result("r3"),
        ],
      }),
    ).toEqual(["finish: 2 of 3 results are wrong", "rating: Rated 2/5"]);
  });

  test("a failed call", () => {
    const call = { id: "c1", name: "feedback", level: "ERROR" } as DevCall;
    expect(found(base, [call])).toEqual(["call-c1: Call feedback error"]);
  });
});
