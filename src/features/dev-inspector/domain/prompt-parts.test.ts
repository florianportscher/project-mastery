import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  callAnswer,
  PROMPT_SECTIONS,
  promptParts,
} from "@/features/dev-inspector/domain/prompt-parts";
import { callDetail } from "@/features/dev-inspector/domain/testing";

const image = (id: string) => ({
  type: "blob",
  modality: "image",
  content: `@@@langfuseMedia:type=image/jpeg|id=${id}|source=bytes@@@`,
});
const partsOf = (name: string, ...user: unknown[]) =>
  promptParts(name, callDetail({ id: "c" }, { user }, "").input).map((p) => [
    p.origin,
    p.title,
    p.text,
    ...p.images,
  ]);

describe("promptParts", () => {
  test("names the origin of each part, the system prompt first", () => {
    expect(
      partsOf(
        "feedback",
        "Course language: German\n\n## The task\n\nAdd.\n\n## The solution in steps\n\n1. Sum",
        "## The answer, corrected\n\n4",
        image("m1"),
      ),
    ).toEqual([
      ["instructions", "System prompt", "Be fair."],
      ["code", "Settings", "Course language: German"],
      ["ai", "The task", "Add."],
      ["ai", "The solution in steps", "1. Sum"],
      ["student", "The answer, corrected", "4"],
      ["student", "Photos", "", "m1"],
    ]);
  });

  test("a chapter's own headings don't cut it up", () => {
    expect(
      partsOf("fix", "## The chapter\n\n[1] ## Forces\n\n## More\n\nText"),
    ).toContainEqual(["ai", "The chapter", "[1] ## Forces\n\n## More\n\nText"]);
  });

  test("page images stand together with their pages", () => {
    expect(
      partsOf(
        "check",
        "Page M1#1:",
        image("a"),
        "Page M1#2:",
        image("b"),
        "The chapter:\n\n[1] Text",
      ).slice(1),
    ).toEqual([
      ["materials", "Page images", "M1#1, M1#2", "a", "b"],
      ["ai", "The chapter", "[1] Text"],
    ]);
  });

  test("a call without known headings shows its message whole", () => {
    expect(partsOf("topic-tree", "## KCs\n\nA")).toContainEqual([
      "other",
      "Message",
      "## KCs\n\nA",
    ]);
  });

  test("knows every heading the tutoring prompts write", () => {
    const files = {
      chapters: ["chapter", "fix", "ask", "graph", "own-start"],
      tasks: ["quick-questions", "tasks", "solve", "feedback", "help"],
    };
    for (const [feature, names] of Object.entries(files))
      for (const name of names) {
        const source = readFileSync(
          `src/features/${feature}/ai/${name}.ts`,
          "utf8",
        );
        const written = [...source.matchAll(/["`]#{2,3} ([A-Z][^"`\\$\n]*)/g)]
          .map((match) => match[1]!.trim())
          .filter((title) => title !== "Exercise");
        expect(written.length, name).toBeGreaterThan(0);
        for (const title of written)
          expect(Object.keys(PROMPT_SECTIONS[name]!), name).toContain(title);
      }
  });
});

describe("callAnswer", () => {
  test("parses a JSON answer and keeps the reasoning apart", () => {
    const { output } = callDetail({ id: "c" }, { user: [] }, { reply: "Yes" }, [
      "Thinking.",
    ]);
    expect(callAnswer(output)).toEqual({
      reasoning: ["Thinking."],
      answer: { reply: "Yes" },
    });
  });

  test("an answer cut off in its JSON stays text; none is null", () => {
    expect(
      callAnswer(callDetail({ id: "c" }, { user: [] }, '{"a": ').output),
    ).toEqual({ reasoning: [], answer: '{"a": ' });
    expect(callAnswer(null).answer).toBeNull();
  });
});
