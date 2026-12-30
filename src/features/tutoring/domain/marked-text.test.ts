import { expect, test } from "vitest";
import { block, fields, isNone } from "./marked-text";

test("finds a part by its name, with LaTeX as written", () => {
  const answer =
    "Some words.\n=== CASE ===\nTake $\\frac{1}{2}$.\n\n===  Verdict ===\nverdict: wrong";

  expect(block(answer, "CASE")).toBe("Take $\\frac{1}{2}$.");
  expect(block(answer, "VERDICT")).toBe("verdict: wrong");
  expect(block(answer, "OTHER")).toBe("");
});

test("reads fields over several lines and in bold", () => {
  const body = "**Verdict:** wrong\n- place: the sum\nand its sign\nmistake: -";

  expect(fields(body, ["verdict", "place", "mistake"])).toEqual({
    verdict: "wrong",
    place: "the sum\nand its sign",
    mistake: "-",
  });
});

test("knows the ways to say nothing", () => {
  for (const nothing of [
    "",
    "-",
    "none",
    "None.",
    "`none`",
    "None, it can be solved.",
  ]) {
    expect(isNone(nothing)).toBe(true);
  }
  expect(isNone("nothing is missing")).toBe(false);
  expect(isNone("None of the values is given")).toBe(false);
  expect(isNone("3")).toBe(false);
});
