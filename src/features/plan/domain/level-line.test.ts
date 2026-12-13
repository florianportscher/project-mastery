import { describe, expect, test } from "vitest";
import { levelLine } from "@/features/plan/domain/level-line";
import type { KcState } from "@/features/plan/domain/levels";

const state = (level: KcState["level"], due: string | null): KcState => ({
  level,
  due,
  followUp: null,
  wrongInARow: 0,
  untestable: false,
});

describe("levelLine", () => {
  test("names New and With help alone", () => {
    expect(levelLine(state("new", null), "2026-12-14")).toBe("New");
    expect(levelLine(state("with_help", null), "2026-12-14")).toBe("With help");
  });

  test("says when an Alone or Kept KC comes back", () => {
    const today = "2026-12-14";
    expect(levelLine(state("alone", "2026-12-15"), today)).toBe(
      "Alone, back tomorrow",
    );
    expect(levelLine(state("kept", "2026-12-21"), today)).toBe(
      "Kept, back in 7 days",
    );
    expect(levelLine(state("alone", "2026-12-14"), today)).toBe(
      "Alone, due now",
    );
    expect(levelLine(state("alone", "2026-12-10"), today)).toBe(
      "Alone, due now",
    );
  });
});
