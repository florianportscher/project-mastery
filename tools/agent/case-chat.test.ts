import { describe, expect, it } from "vitest";
import { chatFacts, scanTable, sentenceCount } from "./case-chat";

const manifest = { appCommits: ["abc1234"], models: ["m"], cost: 0.01 };
const at = (minute: number) =>
  new Date(Date.UTC(2026, 10, 29, 10, minute)).toISOString();
const user = (minute: number, text: string, extra = {}) => ({
  role: "user",
  created_at: at(minute),
  parts: [{ type: "text", text }],
  ...extra,
});
const reply = (minute: number, parts: unknown[], extra = {}) => ({
  role: "assistant",
  created_at: at(minute),
  parts: parts as never,
  ...extra,
});
const start = { type: "step-start" };
const ask = (parts: unknown[]) => ({
  type: "tool-ask",
  state: "output-available",
  input: { prompt: "A case. It has two sentences.", parts },
  output: { questionId: "q1" },
});
const call = (id: string, minute: number, input = 1000, output = "") => ({
  id,
  traceName: "chat-reply",
  startTime: at(minute),
  usage: { input },
  output,
});

const messages = [
  user(0, "Let's start."),
  // a Question made in a later step
  reply(1, [
    start,
    { type: "tool-getTopic", state: "output-available" },
    start,
    ask([{ prompt: "One. Two.", form: "long" }]),
  ]),
  user(2, "typed while open"),
  user(3, "Hint", { move: { kind: "hint" } }),
  user(4, "Part 1: x", { answer: { parts: [] } }),
  // a refused call, then text only after a tool step
  reply(
    5,
    [
      start,
      {
        type: "tool-grade",
        state: "output-available",
        output: { parts: [{ result: "full" }, { result: "wrong" }] },
      },
      start,
      {
        type: "tool-grade",
        state: "output-error",
        errorText: "no",
        toolCallId: "tc1",
      },
      start,
      { type: "text", text: "Done." },
    ],
    { tutor_context: { session: { startedAt: at(0), plannedMinutes: 30 } } },
  ),
  user(6, "typed after grading"),
  // a Question made in the first step
  reply(7, [start, ask([{ prompt: "One." }, { prompt: "Two." }])]),
];
const calls = [
  call("aaaaaaaa11", 1, 2000),
  call("bbbbbbbb22", 5, 5000, "tc1"),
  call("cccccccc33", 7, 3000),
];

describe("chatFacts", () => {
  const facts = chatFacts(manifest, messages as never, calls);

  it("counts Student messages by kind and typed ones with no Question open", () => {
    expect(facts.students).toEqual({
      button: 1,
      typed: 2,
      Hint: 1,
      Submit: 1,
    });
    expect(facts.typedWithoutQuestion).toBe(1);
    expect(facts.hints).toBe(1);
  });

  it("tells a Question made in a later step from one in the first", () => {
    expect(facts.firstStepQuestions).toBe(1);
    expect(facts.laterStepQuestions).toBe(1);
    expect(facts.parts).toEqual([1, 2]);
  });

  it("counts verdicts, refused calls with their call and replies ending on text", () => {
    expect(facts.verdicts).toEqual({ full: 1, wrong: 1 });
    expect(facts.refused).toEqual({ grade: 1 });
    expect(facts.refusedCalls).toEqual(["grade bbbbbbbb"]);
    expect(facts.endedOnText).toEqual(["bbbbbbbb"]);
    expect(facts.minutes).toBe("30 planned, 7 used");
    expect([facts.inputFirst, facts.inputMax]).toEqual([2000, 5000]);
  });
});

describe("scanTable", () => {
  it("puts one column per case and lists the calls behind problem counts", () => {
    const table = scanTable([
      ["case-a", chatFacts(manifest, messages as never, calls)],
      ["case-b", chatFacts(manifest, [], [])],
    ]);
    expect(table.split("\n")[0]).toMatch(/case-a\s+case-b/);
    expect(table).toMatch(/Questions in a later step\s+1\s+0/);
    expect(table).toContain("case-a refused: grade bbbbbbbb");
  });
});

describe("sentenceCount", () => {
  it("counts sentences, not the dots inside numbers", () => {
    expect(sentenceCount("Pay 3.5 percent. Why? Explain!")).toBe(3);
  });
});
