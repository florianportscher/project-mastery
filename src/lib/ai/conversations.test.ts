// @vitest-environment node
import { expect, test } from "vitest";
import {
  conversationsOf,
  openingsOf,
  type StoredCall,
} from "@/lib/ai/conversations";
import type { Json } from "@/lib/supabase/database.types";

const user = (content: Json) => ({ role: "user", content });
const reply = (text: string, tool?: string) => [
  // A message holds more of the reasoning than the answer, or less.
  { type: "reasoning", text: "Hm." },
  ...(text ? [{ type: "text", text }] : []),
  ...(tool
    ? [
        {
          type: "tool-call",
          toolCallId: tool,
          toolName: "python",
          input: { code: "print(4)" },
        },
      ]
    : []),
];
const said = (text: string, tool?: string) => ({
  role: "assistant",
  content: reply(text, tool).slice(tool ? 1 : 0),
});
const result = (tool: string) => ({
  role: "tool",
  content: [
    {
      type: "tool-result",
      toolCallId: tool,
      toolName: "python",
      output: { type: "text", value: "4" },
    },
  ],
});

/** A call that began at `from` and ended at `to`, in seconds. */
const call = (
  id: string,
  [from, to]: [number, number | null],
  messages: Json[] | null,
  answer: Json[] | null,
  task = "chapter_plan",
): StoredCall => {
  const at = (seconds: number) => new Date(seconds * 1000).toISOString();
  return {
    id,
    task,
    startedAt: at(from),
    finishedAt: to === null ? null : at(to),
    contents: messages && {
      request: { messages },
      response: answer && { steps: [{ content: answer }] },
    },
  };
};
/** "a b" for a conversation of a and b; "=b" when b was asked again. */
const shape = (calls: StoredCall[]) =>
  conversationsOf(calls).map((conversation) =>
    conversation.map(({ id, again }) => (again ? `=${id}` : id)).join(" "),
  );

const ask = user("Plan it.");

test("a call that carries on with an earlier answer is the same conversation", () => {
  const second = [ask, said("Let me see", "t1"), result("t1")];
  const calls = [
    call("a", [0, 1], [ask], reply("Let me see", "t1")),
    call("b", [2, 3], second, reply("", "t2")),
    call("c", [4, 5], [...second, said("", "t2"), result("t2")], reply("Done")),
  ];
  expect(conversationsOf(calls)).toEqual([
    [
      { id: "a", after: null, again: false, known: 0 },
      { id: "b", after: "a", again: false, known: 2 },
      { id: "c", after: "b", again: false, known: 4 },
    ],
  ]);
  // Whatever order they are loaded in.
  expect(shape(calls.toReversed())).toEqual(["a b c"]);
});

test("the same request once more begins new work, though it stands with the first", () => {
  const calls = [
    call("a", [0, 1], [ask], reply("Look", "t1")),
    call("b", [2, 3], [ask, said("Look", "t1"), result("t1")], reply("x")),
    call("c", [10, 11], [user("Read")], reply("y")),
    call("d", [12, 13], [user("Read")], reply("z", "t2")),
    call(
      "e",
      [14, 15],
      [user("Read"), said("z", "t2"), result("t2")],
      reply("z"),
    ),
  ];
  expect(shape(calls)).toEqual(["a b", "c =d e"]);
  expect(Object.fromEntries(openingsOf(conversationsOf(calls)))).toEqual({
    a: "a",
    b: "a",
    c: "c",
    d: "d",
    e: "d",
  });
});

test("the same start alone joins nothing: another task, or another answer", () => {
  expect(
    shape([
      call("a", [0, 1], [ask], reply("One")),
      call("b", [2, 3], [ask, said("Two"), user("Go on")], reply("x")),
      call("c", [4, 5], [ask, said("One"), user("Go on")], reply("x"), "solve"),
    ]),
  ).toEqual(["a", "b", "c"]);
});

test("calls at the same time go on each by itself", () => {
  const other = user("Plan another one.");
  expect(
    shape([
      call("a", [0, 5], [ask], reply("A", "ta")),
      call("b", [1, 3], [other], reply("B", "tb")),
      call("b2", [4, 6], [other, said("B", "tb"), result("tb")], reply("B2")),
      call("a2", [6, 7], [ask, said("A", "ta"), result("ta")], reply("A2")),
      // The same question twice at once is no second try.
      call("c", [8, 10], [user("Same")], reply("C")),
      call("d", [9, 10], [user("Same")], reply("D")),
    ]),
  ).toEqual(["a a2", "b b2", "c", "d"]);
});

test("a second try belongs to the first, which failed, was cut off or died", () => {
  expect(
    shape([
      call("failed", [0, 1], [ask], null),
      call("again", [2, 3], [ask], reply("Half a pl")),
      call("third", [4, 5], [ask], reply("A plan")),
      call("next", [6, 7], [ask, said("A plan"), user("Shorter")], null),
      // Its process died, so it never ended.
      call("died", [10, null], [user("Read")], null),
      call("alive", [60, 61], [user("Read")], reply("Read.")),
    ]),
  ).toEqual(["failed =again =third next", "died =alive"]);
  // Hours later it is new work.
  expect(
    shape([
      call("a", [0, 1], [ask], null),
      call("b", [9_000, 9_001], [ask], reply("A plan")),
    ]),
  ).toEqual(["a", "b"]);
});

test("one that begins anew after some steps is a new conversation", () => {
  const later = [ask, said("Look", "t1"), result("t1")];
  expect(
    shape([
      call("a", [0, 1], [ask], reply("Look", "t1")),
      call("b", [2, 3], later, null),
      call("c", [4, 5], [ask], reply("A plan")),
    ]),
  ).toEqual(["a b", "c"]);
});

test("a question after one that failed goes on from the last that worked", () => {
  const first = [ask, said("Hello"), user("Why?")];
  const conversation = conversationsOf([
    call("a", [0, 1], [ask], reply("Hello")),
    call("b", [2, 3], first, null),
    call("c", [900, 901], [ask, said("Hello"), user("And how?")], null),
  ]);
  expect(conversation).toHaveLength(1);
  expect(conversation[0]![2]).toEqual({
    id: "c",
    after: "a",
    again: false,
    known: 2,
  });
});

test("calls whose contents were deleted stand alone", () => {
  expect(
    shape([
      call("a", [0, 1], null, null),
      call("b", [2, 3], null, null),
      call("c", [4, 5], [ask, said("One"), user("Go on")], reply("x")),
    ]),
  ).toEqual(["a", "b", "c"]);
});

test("a structured answer is known again, too", () => {
  const json = '{"units":[]}';
  const stored = call("a", [0, 1], [ask], [{ type: "text", text: json }]);
  stored.contents!.request = { messages: [ask], outputSchema: {} };
  expect(
    shape([stored, call("b", [2, 3], [ask, said(json), user("More")], null)]),
  ).toEqual(["a b"]);
});
