// @vitest-environment node
// The Brief handler: what each tool result tells the model on the next step.
// Shared setup and helpers: handler-testing.ts.
import { describe, expect, test, vi } from "vitest";
import { mockToolModel, useMockModels } from "@/lib/ai/testing";
import {
  COURSE,
  EXAM_2024,
  KLAUSUR_2023,
  OLD_EXAM,
  STUDENT,
  db,
  send,
  userMessage,
} from "./handler-testing";

vi.mock("server-only", () => ({}));

const foundExam = (id: string) =>
  db.tables.exams.find((exam) => exam.id === id)!;

function seedBrief(notes: string | null = null) {
  db.tables.briefs.push({
    course_id: COURSE,
    owner: STUDENT,
    exam_date: "2026-12-03",
    goal: "pass",
    open_book: false,
    formula_sheet: false,
    calculator: true,
    scope_confirmed: true,
    notes,
  });
}

/** A model that makes one tool call, then replies "Ok.". */
const toolModel = (toolName: string, input: Record<string, unknown>) =>
  mockToolModel([[{ toolName, input }]], "Ok.");

/** Sends a message to `model` and returns the prompt of its last step. */
async function lastPrompt(model: ReturnType<typeof toolModel>) {
  await send({ courseId: COURSE, message: userMessage("…") });
  return JSON.stringify(model.doStreamCalls.at(-1)!.prompt);
}

describe("a tool result", () => {
  test("saveBrief with an unknown reference changes nothing and names the valid ones", async () => {
    seedBrief();
    const model = toolModel("saveBrief", {
      goal: "good_grade",
      excludedMaterialIds: ["M1", "M7"],
    });
    useMockModels({ brief: model });

    const prompt = await lastPrompt(model);

    expect(prompt).toContain(
      "Not saved: M7 is no Material reference. Nothing changed. Valid references: M1, M2.",
    );
    expect(prompt).not.toContain("Saved.");
    expect(db.tables.briefs[0]?.goal).toBe("pass");
    expect(db.tables.brief_excluded_materials).toEqual([]);
  });

  test("saveBrief offers no exam before the map is built", async () => {
    seedBrief();
    db.tables.knowledge_map_builds.length = 0;
    const model = toolModel("saveBrief", { examIds: ["E1"] });
    useMockModels({ brief: model });

    const prompt = await lastPrompt(model);

    expect(prompt).toContain("There is no exam to point at yet.");
    expect(prompt).toContain("The Knowledge map is not built yet");
    expect(foundExam(EXAM_2024).confirmed).toBeNull();
  });

  test("saveBrief stores the similarity and the share, and null for either changes nothing", async () => {
    seedBrief();
    useMockModels({
      brief: toolModel("saveBrief", { similarity: "same", goalShare: 40 }),
    });
    await send({ courseId: COURSE, message: userMessage("…") });
    useMockModels({
      brief: toolModel("saveBrief", { similarity: null, goalShare: null }),
    });
    await send({ courseId: COURSE, message: userMessage("…") });

    expect(db.tables.briefs[0]).toMatchObject({
      similarity: "same",
      goal_share: 40,
    });
  });

  test("saveBrief stores the reserved exams, or none, and refuses a reference that is no old exam", async () => {
    seedBrief();
    foundExam(KLAUSUR_2023).confirmed = true;
    foundExam(EXAM_2024).confirmed = true;

    useMockModels({
      brief: toolModel("saveBrief", {
        reservedExamIds: ["E2", "E1"],
      }),
    });
    await send({ courseId: COURSE, message: userMessage("…") });
    expect(db.tables.briefs[0]?.reserved_exam_answered).toBe(true);
    expect(foundExam(KLAUSUR_2023).reserved).toBe(true);
    expect(foundExam(EXAM_2024).reserved).toBe(true);

    const unknown = toolModel("saveBrief", {
      reservedExamIds: ["E2", "E9"],
    });
    useMockModels({ brief: unknown });
    expect(await lastPrompt(unknown)).toContain(
      "Not saved: E9 is no old exam reference. Nothing changed. Valid references: E1, E2.",
    );
    // Nothing changed: both stay reserved.
    expect(foundExam(KLAUSUR_2023).reserved).toBe(true);
    expect(foundExam(EXAM_2024).reserved).toBe(true);

    useMockModels({ brief: toolModel("saveBrief", { reservedExamIds: [] }) });
    await send({ courseId: COURSE, message: userMessage("…") });
    expect(foundExam(KLAUSUR_2023).reserved).toBe(false);
    expect(db.tables.briefs[0]?.reserved_exam_answered).toBe(true);
  });

  test("saveBrief with unknown references keeps the old exams and excluded Materials", async () => {
    seedBrief();
    foundExam(KLAUSUR_2023).confirmed = true;
    foundExam(KLAUSUR_2023).reserved = true;
    db.tables.brief_excluded_materials.push({
      course_id: COURSE,
      material_id: OLD_EXAM,
      owner: STUDENT,
    });
    useMockModels({
      brief: toolModel("saveBrief", {
        examIds: ["E9"],
        excludedMaterialIds: ["M9"],
      }),
    });

    await send({ courseId: COURSE, message: userMessage("…") });

    expect(foundExam(KLAUSUR_2023)).toMatchObject({
      confirmed: true,
      reserved: true,
    });
    expect(db.tables.brief_excluded_materials).toEqual([
      expect.objectContaining({ material_id: OLD_EXAM }),
    ]);
  });

  test("saveBrief stores the Course language the Student asked for", async () => {
    seedBrief();
    useMockModels({
      brief: toolModel("saveBrief", { courseLanguage: "German" }),
    });

    await send({ courseId: COURSE, message: userMessage("Auf Deutsch!") });

    expect(db.tables.courses[0]?.language).toBe("German");
  });

  test("a reply's last step stays on auto for Muse, which refuses toolChoice none", async () => {
    seedBrief();
    const call = { toolName: "saveBrief", input: { goal: "pass" } };
    const model = mockToolModel([[call], [call], [call], [call]], "Ok.");
    useMockModels({ brief: model });

    await send({ courseId: COURSE, message: userMessage("…") });

    expect(model.doStreamCalls.map(({ toolChoice }) => toolChoice)).toEqual([
      ...Array(5).fill({ type: "auto" }),
    ]);
  });

  test("addNote over the notes' limit changes nothing and says so", async () => {
    const full = "x".repeat(19_990);
    seedBrief(full);

    const model = toolModel("addNote", { text: "Heat exchangers!" });
    useMockModels({ brief: model });

    const prompt = await lastPrompt(model);

    expect(prompt).toContain("Not saved: the notes are full. Nothing changed.");
    expect(db.tables.briefs[0]?.notes).toBe(full);
  });
});
