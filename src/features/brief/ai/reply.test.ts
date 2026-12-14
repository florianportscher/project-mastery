import { describe, expect, test, vi } from "vitest";
import type { BriefContext } from "@/features/brief/domain/intake";

vi.mock("@/lib/ai/models", () => ({ aiTask: () => ({}) }));

const { briefReplySettings } = await import("./reply");

const context: BriefContext = {
  fields: {
    examDate: null,
    goal: null,
    openBook: null,
    formulaSheet: null,
    calculator: null,
    similarity: null,
    goalShare: null,
    scopeConfirmed: false,
  },
  notes: null,
  mapBuilt: true,
  materials: [],
  foundExams: [],
  exams: [],
  reservedExam: { answered: false, examIds: [] },
  language: { name: "English", source: "materials" },
  topics: [],
  examScopes: [],
  adminTexts: [],
};

describe("briefReplySettings", () => {
  test("asks in batches, then closes with a link to the Course map", () => {
    const { instructions } = briefReplySettings(
      context,
      "/courses/course-1/map",
    );
    const order = ["1. the exam date", "2. the format", "3. the scope"]
      .concat(["4. the old exams", "5. one open question"])
      .map((batch) => instructions.indexOf(batch));
    expect(order.every((at, i) => at >= 0 && at > (order[i - 1] ?? -1))).toBe(
      true,
    );
    expect(instructions).toContain("[Course map](/courses/course-1/map)");
  });

  test("names the batches whose answers are all stored", () => {
    const { instructions } = briefReplySettings(
      {
        ...context,
        fields: {
          ...context.fields,
          examDate: "2027-03-04",
          goal: "pass",
          openBook: false,
          formulaSheet: null,
          scopeConfirmed: true,
        },
      },
      "/courses/course-1/map",
    );
    expect(instructions).toContain(
      "Batches fully answered, never to ask again: 1 (date and goal), 3 (scope).",
    );
  });

  test("says the Course language is unknown until a Material is parsed", () => {
    const { instructions } = briefReplySettings(
      { ...context, language: { name: "English", source: "fallback" } },
      "/courses/course-1/map",
    );
    expect(instructions).toContain("not known until a Material is parsed");
    expect(instructions).not.toContain("the Materials' own");
  });
});

describe("the references", () => {
  test("the model sees M1, E1 and T1, never an id, once the map is built", () => {
    const { instructions } = briefReplySettings(
      {
        ...context,
        materials: [{ id: "uuid-material", name: "Lecture", excluded: false }],
        foundExams: [
          {
            id: "uuid-exam",
            name: "Klausur 2023",
            confirmed: null,
            asked: false,
            reserved: false,
          },
        ],
        topics: [{ id: "uuid-topic", name: "Integrals", depth: 0 }],
      },
      "/map",
    );
    expect(instructions).toContain('- M1 "Lecture"');
    expect(instructions).toContain('- E1 "Klausur 2023": not answered');
    expect(instructions).toContain('- T1 "Integrals"');
    expect(instructions).not.toContain("uuid-");
  });

  test("before the build, there are no exams and nothing is promised", () => {
    const { instructions } = briefReplySettings(
      { ...context, mapBuilt: false },
      "/map",
    );
    expect(instructions).toContain("The Knowledge map is not built yet");
    expect(instructions).not.toContain("The build found no exams");
    expect(instructions).not.toContain("The reserved exams:");
  });
});
