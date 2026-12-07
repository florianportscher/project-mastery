import { describe, expect, test } from "vitest";
import {
  courseLanguageWithSource,
  materialLanguageAndNotes,
  MAX_NOTES_CHARS,
} from "./language";

describe("materialLanguageAndNotes", () => {
  test("takes the language most pages name and each distinct note once", () => {
    expect(
      materialLanguageAndNotes([
        { language: "English", notes: "Vectors are rows." },
        { language: "German", notes: "" },
        { language: " German ", notes: "Vectors are rows." },
        { language: "x", notes: "⊂ allows equality." },
        { language: null, notes: null },
      ]),
    ).toEqual({
      language: "German",
      notes: "Vectors are rows.\n⊂ allows equality.",
    });
  });

  test("gives none without answers, and cuts long notes", () => {
    expect(materialLanguageAndNotes([])).toEqual({
      language: null,
      notes: null,
    });
    expect(
      materialLanguageAndNotes([
        { language: "English", notes: "n".repeat(2000) },
      ]).notes,
    ).toHaveLength(MAX_NOTES_CHARS);
  });

  test("cuts long notes between characters, never inside one", () => {
    // 𝔽 is two UTF-16 code units; half of it is no text Postgres stores.
    const notes = `${"n".repeat(MAX_NOTES_CHARS - 1)}𝔽 is a field.`;
    expect(
      materialLanguageAndNotes([{ language: "English", notes }]).notes,
    ).toBe(`${"n".repeat(MAX_NOTES_CHARS - 1)}𝔽`);
  });
});

describe("courseLanguageWithSource", () => {
  test("names the chosen, the Materials' own or the fallback", () => {
    expect(courseLanguageWithSource("French", ["German"])).toEqual({
      name: "French",
      source: "chosen",
    });
    expect(courseLanguageWithSource(null, [null, "German"])).toEqual({
      name: "German",
      source: "materials",
    });
    expect(courseLanguageWithSource(null, [null])).toEqual({
      name: "English",
      source: "fallback",
    });
  });
});
