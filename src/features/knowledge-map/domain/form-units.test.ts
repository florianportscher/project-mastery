import { describe, expect, test } from "vitest";
import { characters, formUnits, type UnitChunk } from "./form-units";
import { UNIT_CHARS } from "./teaching-batches";

const chunk = (
  id: string,
  chars: number,
  label = "content",
  materialId = "m1",
  position = 0,
): UnitChunk => ({ id, materialId, label, position, heading: null, chars });

describe("characters", () => {
  test("counts a character outside the basic plane once", () => {
    expect(characters("a𝑥b")).toBe(3);
    expect("a𝑥b".length).toBe(4);
  });
});

describe("formUnits", () => {
  test("packs each Material's content chunks in reading order", () => {
    const units = formUnits({
      materialIds: ["m1", "m2"],
      chunks: [
        chunk("b", 7_000, "content", "m1", 2),
        chunk("a", 7_000, "content", "m1", 1),
        chunk("c", 100, "content", "m2", 1),
      ],
      exercises: [],
    });

    expect(units).toEqual([
      { kind: "content", materialId: "m1", batch: 0, chunkIds: ["a"] },
      { kind: "content", materialId: "m1", batch: 1, chunkIds: ["b"] },
      { kind: "content", materialId: "m2", batch: 0, chunkIds: ["c"] },
    ]);
  });

  test("counts an Exercise's chunks joined by blank lines, so one more chunk can cut the batch", () => {
    const chunks = [
      chunk("q1", 5_999, "exercise"),
      chunk("q2", 5_999, "exercise"),
      chunk("q3", 2, "exercise"),
    ];
    const exercises = [
      { questionChunkIds: ["q1"], solutionChunkIds: [] },
      { questionChunkIds: ["q2"], solutionChunkIds: [] },
    ];
    // 5,999 + 5,999 fits UNIT_CHARS; a third chunk's two joining characters
    // and its own two push the second Exercise over.
    expect(5_999 * 2).toBeLessThanOrEqual(UNIT_CHARS);
    const together = formUnits({ materialIds: ["m1"], chunks, exercises });
    expect(together.map((unit) => unit.chunkIds)).toEqual([["q1", "q2"]]);

    const apart = formUnits({
      materialIds: ["m1"],
      chunks,
      exercises: [
        exercises[0]!,
        { questionChunkIds: ["q2", "q3"], solutionChunkIds: [] },
      ],
    });
    expect(apart.map((unit) => unit.chunkIds)).toEqual([["q1"], ["q2"]]);
  });

  test("leaves out a chunk gone and an Exercise without a question chunk", () => {
    const units = formUnits({
      materialIds: ["m1"],
      chunks: [chunk("q1", 10, "exercise"), chunk("s1", 10, "solution")],
      exercises: [
        { questionChunkIds: ["gone", "q1"], solutionChunkIds: ["s1", "gone"] },
        { questionChunkIds: ["gone"], solutionChunkIds: ["s1"] },
      ],
    });

    expect(units).toEqual([
      {
        kind: "exercise",
        materialId: "m1",
        batch: 0,
        chunkIds: ["q1"],
        exercises: [{ questionChunkIds: ["q1"], solutionChunkIds: ["s1"] }],
      },
    ]);
  });
});
