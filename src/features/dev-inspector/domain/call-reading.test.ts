import { describe, expect, test } from "vitest";
import {
  readCall,
  sumShares,
  unreadCall,
} from "@/features/dev-inspector/domain/call-reading";
import { callDetail, devCall } from "@/features/dev-inspector/domain/testing";

const billed = {
  inputTokens: 1000,
  outputTokens: 300,
  reasoningTokens: 200,
  cost: 0.04,
  inputCost: 0.01,
  outputCost: 0.03,
};

describe("readCall", () => {
  test("the shares add up to what was billed, what went in first", () => {
    const { shares } = readCall(
      callDetail(
        { id: "c", name: "help", ...billed },
        { system: "x".repeat(50), user: ["## The task\n\n" + "y".repeat(50)] },
        { reply: "Look at the sum." },
      ),
    );
    expect(shares.map((s) => [s.of, Math.round(s.tokens)])).toEqual([
      ["instructions", 500],
      ["ai", 500],
      ["reasoning", 200],
      ["answer", 100],
    ]);
    expect(shares.reduce((sum, s) => sum + s.cost, 0)).toBeCloseTo(0.04);
    expect(sumShares([]).length).toBe(0);
  });

  test("images take the tokens the text does not", () => {
    const { shares } = readCall(
      callDetail(
        { id: "c", name: "check", ...billed },
        {
          system: "x".repeat(350),
          user: [{ type: "blob", content: "|id=m|" }],
        },
        "",
      ),
    );
    expect(shares.find((s) => s.of === "instructions")?.tokens).toBe(100);
    expect(shares.find((s) => s.of === "materials")?.tokens).toBe(900);
  });

  test("says in one line what came of a call", () => {
    const outcome = (name: string, answer: unknown) =>
      readCall(callDetail({ id: "c", name }, { user: [] }, answer)).outcome;
    expect(
      outcome("check", {
        claims: [{ verdict: "right" }, { verdict: "wrong" }],
      }),
    ).toBe("2 claims checked, 1 wrong");
    expect(
      outcome("feedback", {
        readable: true,
        steps: [{ flaws: [] }, { flaws: [{ kind: "small" }] }],
      }),
    ).toBe("step 1: no flaw · step 2: small");
    // Sessions from before the flaws gave a judgement.
    expect(outcome("feedback", { steps: [{ judgement: "slip" }] })).toBe(
      "step 1: slip",
    );
    expect(outcome("tasks", { tasks: "not a list" })).toBe("0 tasks");
  });

  test("an unread call keeps its figures", () => {
    const call = devCall({ id: "c", ...billed });
    expect(unreadCall(call)).toMatchObject({ call, parts: [], answer: null });
  });
});
