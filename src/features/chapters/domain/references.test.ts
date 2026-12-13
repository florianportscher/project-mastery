import { describe, expect, test } from "vitest";
import {
  toShortReferences,
  toStoredReferences,
  withoutMissingMaterials,
} from "./references";

const ID = "0c6f4b52-1b0e-4c1a-9e43-3f1d6a3c2b11";
const names = [{ id: ID, short: "M1" }];

describe("references", () => {
  test("are stored with the Material's id and shown to calls by short name", () => {
    const text =
      "It is $p$ ([p. 12](M1#12)).\n\n![Curve](M1#12/1) and [p. 3](M9#3)";
    const stored = toStoredReferences(text, names);
    expect(stored).toBe(
      `It is $p$ ([p. 12](${ID}#12)).\n\n![Curve](${ID}#12/1) and [p. 3](M9#3)`,
    );
    expect(toShortReferences(stored, names)).toBe(text);
  });

  test("of a deleted Material keep a link's words and drop its pictures", () => {
    const stored = `See ([p. 12](${ID}#12)).\n\n![Curve](${ID}#12/1)`;
    expect(withoutMissingMaterials(stored, new Set())).toBe("See (p. 12).\n\n");
    expect(withoutMissingMaterials(stored, new Set([ID]))).toBe(stored);
  });
});
