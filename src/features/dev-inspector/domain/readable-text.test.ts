import { expect, test } from "vitest";
import { readableText } from "@/features/dev-inspector/domain/readable-text";

test("references read as words, in a prompt and in a stored chapter", () => {
  expect(readableText("See [p. 5](M5#5).")).toBe("See p. 5 · M5#5.");
  expect(readableText("See [p. 5](99e97f30-d06b#5).")).toBe("See p. 5.");
  expect(readableText("![A beam](M1#22/1)")).toBe(
    "*(Picture on p. 22: A beam)*",
  );
});

test("placeholders survive Markdown and formulas", () => {
  expect(readableText("$F = {{force_kN}}$")).toBe(
    "$F = \\{\\{force\\_kN\\}\\}$",
  );
});

test("typed line breaks stay", () => {
  expect(readableText("a) yes\nb) no", true)).toBe("a) yes  \nb) no");
  expect(readableText("a) yes\nb) no")).toBe("a) yes\nb) no");
});
