import { describe, expect, test } from "vitest";
import {
  sessionEvents,
  type SessionData,
} from "@/features/dev-inspector/domain/session-events";
import type { DevCall } from "@/features/dev-inspector/types";

const at = (m: number) => `2026-12-01T10:0${m}:00Z`;

const data: SessionData = {
  session: {
    id: "s1",
    startedAt: at(0),
    finishedAt: at(5),
    rating: 2,
    ratingNote: "too long",
    selfRating: null,
    question: null,
  },
  chapter: null,
  tasks: [
    {
      id: "t1",
      kind: "quick",
      earlier: false,
      statement: "What is 1+1?",
      choices: ["1", "2"],
      correctChoice: 1,
      steps: null,
      solution: null,
      finalAnswers: null,
      unsure: null,
      createdAt: at(1),
      kcIds: ["k1"],
    },
  ],
  answers: [
    {
      id: "a1",
      taskId: "t1",
      choice: 1,
      text: null,
      read: null,
      help: null,
      judgement: { verdict: "right" },
      correction: null,
      correctedJudgement: null,
      createdAt: at(2),
    },
  ],
  results: [
    {
      id: "r1",
      answerId: "a1",
      kcId: "k1",
      verdict: "right",
      disputed: false,
      mistake: null,
      createdAt: at(2),
    },
  ],
  kcNames: new Map([["k1", "Addition"]]),
};

const call = (id: string, startTime: string): DevCall => ({
  id,
  name: "feedback",
  model: "m",
  startTime,
  endTime: null,
  level: "DEFAULT",
  statusMessage: null,
  inputTokens: 0,
  outputTokens: 0,
  cost: 0.01,
  materialId: null,
  unitKey: null,
  inSession: true,
  refs: ["s1"],
});

describe("sessionEvents", () => {
  test("orders rows by time, stored rows before calls at equal time", () => {
    const events = sessionEvents(data, [call("c1", at(2)), call("c0", at(1))]);
    expect(events.map((e) => e.id)).toEqual([
      "start",
      "task-t1",
      "call-c0",
      "answer-a1",
      "result-r1",
      "call-c1",
      "finish",
      "rating",
    ]);
  });

  test("a row carries its full text", () => {
    const task = sessionEvents(data, []).find((e) => e.id === "task-t1")!;
    expect(task.summary).toContain("Quick question on Addition");
    expect(task.parts).toContainEqual({ label: "Choices", text: "0 1\n1 * 2" });
  });
});
