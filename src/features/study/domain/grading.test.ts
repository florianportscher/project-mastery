import { expect, test } from "vitest";
import { checkedResult, eachPositionOnce } from "./grading";

test("a mismatch turns full into partial and leaves the rest", () => {
  expect(checkedResult("full", "mismatch")).toBe("partial");
  expect(checkedResult("wrong", "mismatch")).toBe("wrong");
  expect(checkedResult("full", "match")).toBe("full");
});

test("each part's position once and no other", () => {
  expect(eachPositionOnce([2, 1], [1, 2])).toBe(true);
  expect(eachPositionOnce([1, 1], [1, 2])).toBe(false);
  expect(eachPositionOnce([1], [1, 2])).toBe(false);
  expect(eachPositionOnce([1, 3], [1, 2])).toBe(false);
});
