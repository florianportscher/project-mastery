import { describe, expect, test } from "vitest";
import {
  buildCloseInput,
  openWrongIdeasOf,
  touchedTopicNotes,
  type CloseSource,
} from "./close";

describe("buildCloseInput", () => {
  const source: CloseSource = {
    messages: [
      { role: "user", parts: [{ type: "text", text: "Hi" }] },
      {
        role: "assistant",
        parts: [
          { type: "text", text: "Let's start." },
          { type: "tool-ask", input: { leadIn: "Try this.", prompt: "Why?" } },
          { type: "data-material", data: {} },
        ],
      },
      { role: "assistant", parts: [{ type: "tool-grade" }] },
    ],
    questions: [
      {
        prompt: "Why?",
        answer: "Mass flow.",
        attempts: [
          { kcId: "k1", kcName: "Thrust", result: "partial", help: "hint" },
        ],
      },
    ],
    topics: [{ id: "t1", name: "Thrust", note: null, openWrongIdeas: [] }],
    memory: "x".repeat(3_001),
  };

  test("keeps the messages' text and lead-ins, leaves tool calls out and condenses a long Memory", () => {
    expect(buildCloseInput(source)).toEqual({
      transcript: [
        { role: "student", text: "Hi" },
        { role: "tutor", text: "Let's start.\nTry this." },
      ],
      questions: source.questions,
      topics: source.topics,
      memory: source.memory,
      condensesMemory: true,
    });
  });

  test("a short Memory is not condensed", () => {
    expect(buildCloseInput({ ...source, memory: "Short." })).toMatchObject({
      condensesMemory: false,
    });
  });

  test("a session without a Student message gets no call", () => {
    expect(
      buildCloseInput({ ...source, messages: source.messages.slice(1) }),
    ).toBeNull();
  });
});

describe("touchedTopicNotes", () => {
  const input = buildCloseInput({
    messages: [{ role: "user", parts: [{ type: "text", text: "Hi" }] }],
    questions: [
      {
        prompt: "Why?",
        answer: "Exit area.",
        attempts: [
          { kcId: "k1", kcName: "Thrust", result: "wrong", help: "some" },
        ],
      },
    ],
    topics: [
      {
        id: "t1",
        name: "Thrust",
        note: "Old.",
        openWrongIdeas: [{ kcId: "k2", text: "Thinks mass flow is speed." }],
      },
      { id: "t2", name: "Nozzles", note: null, openWrongIdeas: [] },
    ],
    memory: "",
  })!;
  const note = (topicId: string, text: string, kcIds: string[] = []) => ({
    topicId,
    text,
    openWrongIdeas: kcIds.map((kcId) => ({ kcId, text: `Wrong on ${kcId}.` })),
  });

  test("keeps the first note of each touched Topic and drops any other", () => {
    expect(
      touchedTopicNotes(input, [
        note("t1", "New."),
        note("t9", "Not touched."),
        note("t1", "Again."),
      ]),
    ).toEqual([note("t1", "New.")]);
  });

  test("keeps open wrong ideas on an Attempt's or a carried-over KC and drops one on any other", () => {
    expect(
      touchedTopicNotes(input, [note("t1", "New.", ["k1", "k2", "k9"])]),
    ).toEqual([note("t1", "New.", ["k1", "k2"])]);
  });
});

test("openWrongIdeasOf skips a stored entry of another shape", () => {
  expect(
    openWrongIdeasOf([{ kcId: "k1", text: "Wrong." }, { kcId: 1 }, "x"]),
  ).toEqual([{ kcId: "k1", text: "Wrong." }]);
  expect(openWrongIdeasOf(null)).toEqual([]);
});
