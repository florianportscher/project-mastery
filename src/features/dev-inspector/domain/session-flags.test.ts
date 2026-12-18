import { describe, expect, test } from "vitest";
import { unreadCall } from "@/features/dev-inspector/domain/call-reading";
import type { SessionData } from "@/features/dev-inspector/domain/session-data";
import { sessionFlags } from "@/features/dev-inspector/domain/session-flags";
import {
  devCall,
  emptySession as base,
  sessionAnswer,
  sessionTask,
} from "@/features/dev-inspector/domain/testing";
import type { DevCall } from "@/features/dev-inspector/types";

const task = (id: string, kind = "new") => sessionTask({ id, kind });
const answer = (
  id: string,
  extra: Partial<SessionData["answers"][number]> = {},
) => sessionAnswer({ id, taskId: "t1", ...extra });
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
  sessionFlags(data, calls.map(unreadCall)).map((f) => `${f.rowId}: ${f.text}`);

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
      expect.stringContaining("task-t1: Task (new)"),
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
      expect.stringContaining("results-a1"),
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
    const call = devCall({ id: "c1", name: "feedback", level: "ERROR" });
    expect(found(base, [call])).toEqual(['call-c1: "Judge the answer" failed']);
  });

  test("tasks prepared again and again, and none came of it", () => {
    const calls = ["a", "b"].map((id) => devCall({ id, name: "tasks" }));
    expect(found(base, calls)).toEqual([
      "prepare: 2 calls prepared tasks, and the session has none",
    ]);
    expect(found({ ...base, tasks: [task("t1")] }, calls)).toEqual([]);
  });
});
