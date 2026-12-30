import { describe, expect, test } from "vitest";
import { parseDrawing } from "./drawing";

const curve = (formula: string) => {
  const drawing = parseDrawing("curve", `x: n, 0 to 2\nf: ${formula} | f`);
  if (drawing.kind !== "curve") throw new Error("no curve");
  const { values } = drawing.curves[0]!;
  return [values[0], values.at(-1)];
};

describe("curves", () => {
  test.each([
    ["20 + 3*x", [20, 26]],
    ["-x**2", [-0, -4]],
    ["2**-x", [1, 0.25]],
    ["2 - 1 - x", [1, -1]],
    ["(1 + x) / 2 * 4", [2, 6]],
    ["sqrt(4*x*2) + 1e1", [10, 14]],
    ["1/x", [null, 0.5]],
  ])("calculates %s", (formula, ends) => {
    expect(curve(formula)).toEqual(ends);
  });

  test.each(["alert(1)", "x.constructor", "constructor(x)", "2 x", "(x", ""])(
    "refuses %j",
    (formula) => {
      expect(() => curve(formula)).toThrow(/may only use/);
    },
  );

  test("reads labels, range and points", () => {
    expect(
      parseDrawing(
        "curve",
        "title: Cost\nx: units sold, in 100, 0 to 10\ny: euros\nf: x | total\npoint: 4, 32 | even",
      ),
    ).toMatchObject({
      title: "Cost",
      x: { label: "units sold, in 100", from: 0, to: 10 },
      y: "euros",
      points: [{ x: 4, y: 32, label: "even" }],
    });
  });
});

test("reads bars, a tree and steps", () => {
  expect(
    parseDrawing("bars", "y: loaves\nbar: Ana | 2\nbar: Ben | 1 | less"),
  ).toMatchObject({
    unit: "loaves",
    bars: [
      { label: "Ana", value: 2, note: "" },
      { label: "Ben", value: 1, note: "less" },
    ],
  });
  expect(
    parseDrawing("tree", "- Feathers?\n  - [yes] Bird\n  - [no] Not a bird"),
  ).toMatchObject({
    roots: [
      {
        label: "Feathers?",
        children: [{ edge: "yes", label: "Bird" }, { edge: "no" }],
      },
    ],
  });
  expect(parseDrawing("steps", "Order\n-> paid\nGoods leave")).toMatchObject({
    steps: [
      { label: "Order", next: "paid" },
      { label: "Goods leave", next: "" },
    ],
  });
});

test.each([
  ["bars", "bar: Ana | two"],
  ["curve", "f: x"],
  ["tree", "no list"],
  ["steps", "one"],
  ["pie", ""],
])("says what %s needs", (kind, source) => {
  expect(() => parseDrawing(kind, source)).toThrow(/needs|no drawing/);
});
