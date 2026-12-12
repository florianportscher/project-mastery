import { expect, test } from "vitest";
import { cutText } from "./cut-text";

test("cuts to the limit", () => {
  expect(cutText("abcdef", 3)).toBe("abc");
  expect(cutText("abc", 3)).toBe("abc");
});

test("does not leave half of a character", () => {
  expect(cutText("ab𝔽cd", 3)).toBe("ab");
  expect(cutText("ab𝔽cd", 4)).toBe("ab𝔽");
  expect(cutText("😀😀", 3)).toBe("😀");
});
