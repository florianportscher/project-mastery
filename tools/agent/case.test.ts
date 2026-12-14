import { describe, expect, it } from "vitest";
import { citedObservations } from "./case";
import { inputOf } from "./case-call";

describe("citedObservations", () => {
  it("adds issues once, in order, with or without #", () => {
    expect(citedObservations([419, 417], ["#418", "417"])).toEqual([
      417, 418, 419,
    ]);
  });

  it("refuses what is no issue number", () => {
    expect(() => citedObservations([], ["abc"])).toThrow("Not issue numbers");
  });
});

describe("inputOf", () => {
  const call = (input: unknown) =>
    ({ id: "x", input }) as Parameters<typeof inputOf>[0];

  it("gives a call's messages and tools as archived", () => {
    const input = {
      messages: [{ role: "system", content: "You write." }],
      tools: [{ name: "search", inputSchema: {} }],
    };
    expect(inputOf(call(JSON.stringify(input)))).toEqual(input);
  });

  it("reads a bare list of messages", () => {
    const messages = [{ role: "user", content: "hi" }];
    expect(inputOf(call(JSON.stringify(messages)))).toEqual({
      messages,
      tools: [],
    });
  });
});
