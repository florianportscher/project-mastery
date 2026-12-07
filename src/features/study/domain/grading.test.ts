import { expect, test } from "vitest";
import { checkedResult } from "./grading";

test("a mismatch turns full into partial and leaves the rest", () => {
  expect(checkedResult("full", "mismatch")).toBe("partial");
  expect(checkedResult("wrong", "mismatch")).toBe("wrong");
  expect(checkedResult("full", "match")).toBe("full");
});
