import { describe, expect, test } from "vitest";
import { readCall } from "@/features/dev-inspector/domain/call-reading";
import type { SessionData } from "@/features/dev-inspector/domain/session-data";
import { sessionStory } from "@/features/dev-inspector/domain/session-story";
import {
  callDetail,
  emptySession,
  sessionAnswer,
  sessionTask,
} from "@/features/dev-inspector/domain/testing";

const at = (minute: number) =>
  `2026-12-01T10:${String(minute).padStart(2, "0")}:00Z`;
const call = (
  id: string,
  name: string,
  minute: number,
  refs: string[],
  user: string[] = [],
  answer: unknown = {},
  level = "DEFAULT",
) =>
  readCall(
    callDetail(
      { id, name, refs, level, startTime: at(minute), endTime: at(minute) },
      { user },
      answer,
    ),
  );
const ids = (data: SessionData, calls: ReturnType<typeof call>[]) =>
  sessionStory(data, calls).map((phase) => [
    phase.id,
    ...phase.items.map((item) => item.id),
  ]);

const line = (judgement: string) => [
  { step: 0, kcId: "k1", judgement, reason: "" },
];

describe("sessionStory", () => {
  test("a task reads from its statement to its results", () => {
    const data: SessionData = {
      ...emptySession,
      tasks: [sessionTask({ id: "t1" })],
      answers: [
        sessionAnswer({
          id: "a1",
          taskId: "t1",
          // The row is made with the first hint, before the answer.
          createdAt: at(2),
          help: [{ kind: "hint", question: null, reply: "Add.", steps: [0] }],
          judgement: line("wrong"),
          correction: "4",
          correctedJudgement: line("right"),
        }),
      ],
      results: [
        {
          id: "r1",
          answerId: "a1",
          kcId: "k1",
          verdict: "with_help",
          disputed: false,
          mistake: null,
          change: null,
          createdAt: at(8),
        },
      ],
    };
    const calls = [
      call("h0", "help", 2, ["t1"], [], {}, "ERROR"),
      call("h1", "help", 3, ["t1"], ["## The Student asks for a hint"]),
      call("f1", "feedback", 5, ["t1"], ["## The answer\n\n5"]),
      call("f2", "feedback", 7, ["t1"], ["## The earlier answer\n\n5"]),
    ];
    expect(ids(data, calls)).toEqual([
      [
        "phase-t1",
        "task-t1",
        "asked-h0",
        "call-h0",
        "asked-h1",
        "call-h1",
        "reply-h1",
        "answer-a1",
        "call-f1",
        "feedback-a1",
        "correction-a1",
        "call-f2",
        "corrected-a1",
        "results-a1",
      ],
    ]);
  });

  test("phases stand in the order the Student met them, each call once", () => {
    const data: SessionData = {
      ...emptySession,
      session: { ...emptySession.session, finishedAt: at(30), rating: 4 },
      chapter: {
        id: "ch",
        status: "checked",
        version: 2,
        text: "Text",
        question: "Why?",
        reply: "So.",
        createdAt: at(1),
        updatedAt: at(9),
        kcIds: ["k1"],
      },
      tasks: [
        sessionTask({ id: "q1", kind: "quick", choices: ["1", "2"] }),
        sessionTask({ id: "untouched" }),
        sessionTask({ id: "t1" }),
      ],
      answers: [sessionAnswer({ id: "a1", taskId: "t1", createdAt: at(12) })],
    };
    const calls = [
      call("q", "quick-questions", 0, ["s1"]),
      call("c", "chapter", 2, ["ch"], [], "Text"),
      call("t", "tasks", 3, ["s1"]),
      call("k", "check", 4, ["ch"]),
      call("w", "ask", 9, ["ch"], ["## The question\n\nWhy?"], {
        reply: "So.",
      }),
      call("x", "something-new", 20, ["s1"]),
    ];
    expect(ids(data, calls)).toEqual([
      ["quick", "call-q", "task-q1"],
      [
        "chapter",
        "call-c",
        "call-k",
        "chapter-ch",
        "asked-w",
        "call-w",
        "reply-w",
      ],
      ["prepare", "call-t"],
      ["phase-t1", "task-t1", "answer-a1"],
      ["other", "call-x"],
      ["phase-untouched", "task-untouched", "open-untouched"],
      ["finish", "rating"],
    ]);
  });

  test("without traced calls the stored rows still tell it", () => {
    const data: SessionData = {
      ...emptySession,
      session: { ...emptySession.session, question: "What is a sum?" },
      tasks: [sessionTask({ id: "t1" })],
      answers: [
        sessionAnswer({
          id: "a1",
          taskId: "t1",
          help: [{ kind: "question", question: "Sum?", reply: "+", steps: [] }],
          judgement: line("right"),
        }),
      ],
    };
    expect(ids(data, [])).toEqual([
      ["own", "own-question"],
      [
        "phase-t1",
        "task-t1",
        "help-a1-0",
        "help-reply-a1-0",
        "answer-a1",
        "feedback-a1",
      ],
    ]);
  });
});
