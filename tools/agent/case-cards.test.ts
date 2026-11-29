import { describe, expect, it } from "vitest";
import { cards } from "./case-cards";
import type { UiMessage } from "./case-chat";

const MAT = "11111111-1111-1111-1111-111111111111";
const snapshot = {
  materials: [{ id: MAT, name: "Slides" }],
  chunks: [
    { id: "aaaaaaaa-1", materialId: MAT, pageFrom: 1, pageTo: 2 },
    { id: "bbbbbbbb-2", materialId: MAT, pageFrom: 5, pageTo: 6 },
    { id: "cccccccc-3", materialId: MAT, pageFrom: 9, pageTo: 9 },
  ],
  kcs: [{ id: "k1", name: "Secret KC name", sources: ["aaaaaaaa-1"] }],
} as unknown as Parameters<typeof cards>[1];
const chunks = [
  { id: "aaaaaaaa-1", markdown: "Bond prices fall." },
  { id: "bbbbbbbb-2", markdown: "Duration." },
  { id: "cccccccc-3", markdown: "Unrelated." },
];

const messages: UiMessage[] = [
  {
    role: "assistant",
    created_at: "2026-11-29T10:00:00Z",
    parts: [
      {
        type: "text",
        text: "See [p5](/courses/c/materials/" + MAT + "?pages=5).",
      },
      {
        type: "tool-ask",
        state: "output-available",
        input: {
          prompt: "The case.",
          parts: [
            { form: "choice", kcId: "k1", prompt: "Pick", options: ["a", "b"] },
          ],
        },
      },
    ],
  },
  {
    role: "user",
    created_at: "2026-11-29T10:01:00Z",
    answer: { parts: [{ text: "STUDENT ANSWER" }] },
    parts: [{ type: "text", text: "STUDENT ANSWER" }],
  },
  {
    role: "assistant",
    created_at: "2026-11-29T10:02:00Z",
    parts: [
      {
        type: "tool-grade",
        input: {
          results: [{ position: 1, result: "wrong", note: "GRADE NOTE" }],
        },
      },
    ],
  },
];

describe("cards", () => {
  const text = cards(messages, snapshot, chunks).join("\n");

  it("shows the Question with the chunks of its KCs and linked pages, once each", () => {
    expect(text).toContain("== Question 1 · 10:00 ==");
    expect(text).toContain("Part 1 (choice): Pick\n  options: a | b");
    expect(text).toContain("Slides, pages 1-2");
    expect(text).toContain("Bond prices fall.");
    expect(text).toContain("Duration.");
    expect(text).not.toContain("Unrelated.");
  });

  it("holds no Student answer, grade note or KC name", () => {
    expect(text).not.toContain("STUDENT ANSWER");
    expect(text).not.toContain("GRADE NOTE");
    expect(text).not.toContain("Secret KC name");
  });
});
