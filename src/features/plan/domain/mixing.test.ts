import { describe, expect, it } from "vitest";
import { kcStates, type CountedResult } from "./levels";
import { mixDueKcs, type MixInput } from "./mixing";

const kept = (kcId: string, lastDay: string): CountedResult[] => [
  { kcId, verdict: "right", day: "2026-12-01", disputed: false },
  { kcId, verdict: "right", day: lastDay, disputed: false },
];
const kc = (id: string, topicIds: string[] = []) => ({
  id,
  name: id,
  materialIds: [],
  topicIds,
});

const input = (overrides: Partial<MixInput>): MixInput => ({
  today: "2026-12-10",
  kcs: [],
  prerequisites: [],
  exercises: [],
  order: [],
  states: new Map(),
  ...overrides,
});

describe("mixDueKcs", () => {
  it("puts due KCs that share an Exercise, a Topic or a Prerequisite together, with what is due soon", () => {
    const groups = mixDueKcs(
      input({
        // Kept on 12-02 comes back 12-05: due. Kept on 12-09 comes back 12-12: soon.
        states: kcStates([
          ...kept("a", "2026-12-02"),
          ...kept("b", "2026-12-02"),
          ...kept("c", "2026-12-02"),
          ...kept("d", "2026-12-09"),
          ...kept("e", "2026-12-02"),
          ...kept("far", "2026-12-12"),
        ]),
        kcs: [
          kc("a", ["t1"]),
          kc("b", ["t1"]),
          kc("c"),
          kc("d"),
          kc("e"),
          kc("far"),
        ],
        exercises: [{ kcIds: ["b", "d"], oldExam: false, materialId: null }],
        prerequisites: [{ from: "e", to: "far" }],
        order: ["e", "a", "b", "c", "d", "far"].map((kcId) => ({
          kcId,
          priority: kcId === "a" ? 3 : 1,
        })),
      }),
    );
    expect(groups).toEqual([["a", "b", "d"], ["e"], ["c"]]);
  });

  it("brings at most five tasks of at most four KCs, the highest Priority first", () => {
    const ids = Array.from({ length: 30 }, (_, i) => `k${i}`);
    const groups = mixDueKcs(
      input({
        states: kcStates(ids.flatMap((id) => kept(id, "2026-12-02"))),
        kcs: ids.map((id) => kc(id, [`t${Number(id.slice(1)) % 2}`])),
        order: ids.map((kcId, i) => ({ kcId, priority: i === 29 ? 3 : 1 })),
      }),
    );
    expect(groups).toHaveLength(5);
    expect(groups.every((group) => group.length === 4)).toBe(true);
    expect(groups[0]![0]).toBe("k29");
  });
});
