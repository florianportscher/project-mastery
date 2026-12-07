import { describe, expect, test } from "vitest";
import { askInputSchema } from "@/features/study/ai/ask-schema";
import { askInSchemaOrder } from "./ask-order";

describe("askInSchemaOrder", () => {
  test("puts the arguments back in the order of the ask schema, parts and part keys too", () => {
    const stored = {
      prompt: "Case.",
      parts: [
        {
          form: "short",
          prompt: "Name it.",
          kcId: "k1",
          options: null,
          expected: ["It."],
        },
      ],
      leadIn: "",
      problemId: null,
    };
    const ordered = askInSchemaOrder(stored) as typeof stored;
    expect(Object.keys(ordered)).toEqual([
      "leadIn",
      "parts",
      "prompt",
      "problemId",
    ]);
    expect(Object.keys(ordered.parts[0]!)).toEqual([
      "expected",
      "form",
      "options",
      "prompt",
      "kcId",
    ]);
  });

  test("keeps a call without expected, and what is no object", () => {
    const old = { leadIn: "", prompt: "Case.", parts: [{ prompt: "Q." }] };
    expect(Object.keys(askInSchemaOrder(old) as object)).toEqual([
      "leadIn",
      "parts",
      "prompt",
    ]);
    expect(askInSchemaOrder("text")).toBe("text");
  });

  test("lists the keys of the schema in its order", () => {
    const keys = Object.keys(askInputSchema.shape);
    const input = Object.fromEntries(keys.toReversed().map((k) => [k, 1]));
    expect(Object.keys(askInSchemaOrder(input) as object)).toEqual(keys);
    const partKeys = Object.keys(askInputSchema.shape.parts.element.shape);
    const part = Object.fromEntries(partKeys.toReversed().map((k) => [k, 1]));
    const { parts } = askInSchemaOrder({ parts: [part] }) as {
      parts: object[];
    };
    expect(Object.keys(parts[0]!)).toEqual(partKeys);
  });
});
