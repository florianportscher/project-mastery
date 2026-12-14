// @vitest-environment node
import { describe, expect, test, vi } from "vitest";
import { fakeSupabase, type FakeRow } from "@/lib/supabase/testing";
import type { Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));

vi.mock("@/features/usage/server", async (original) => ({
  ...(await original<object>()),
  meteredEmbed: async () => [[0.1, 0.2]],
}));

const { loadExamSources, loadSources, searchSources } =
  await import("./sources");

/**
 * The one reader of every tutoring call (#624, rule 4): what the Brief
 * excludes and the Reserved exams never reach a call.
 */

const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";
const material = (id: string, position: number): FakeRow => ({
  id,
  course_id: COURSE,
  name: id,
  position,
  parse_status: "parsed",
});
const chunk = (id: string, materialId: string, page: number): FakeRow => ({
  id,
  course_id: COURSE,
  material_id: materialId,
  position: page,
  page_from: page,
  page_to: page,
  markdown: `Text of ${id}.`,
  heading: null,
});
const exercise = (id: string, examId: string | null, position: number) => ({
  id,
  course_id: COURSE,
  question_chunk_id: `q-${id}`,
  difficulty: 1,
  final_answers: null,
  exam_id: examId,
  position,
});

function db(examRuns: FakeRow[] = []) {
  return fakeSupabase({
    tables: {
      exam_runs: examRuns,
      materials: [
        material("script", 0),
        material("excluded", 1),
        material("exam", 2),
      ],
      brief_excluded_materials: [
        { course_id: COURSE, material_id: "excluded" },
      ],
      exams: [
        { id: "old", course_id: COURSE, confirmed: true, reserved: false },
        { id: "reserved", course_id: COURSE, confirmed: true, reserved: true },
      ],
      chunks: [
        chunk("c-script", "script", 3),
        chunk("c-excluded", "excluded", 1),
        chunk("q-sheet", "script", 4),
        chunk("q-old", "exam", 1),
        chunk("q-reserved", "exam", 2),
        chunk("q-excluded", "excluded", 2),
      ],
      material_pages: [
        {
          material_id: "script",
          page_number: 3,
          units: [{ markdown: "Page 3.", label: "content" }],
          pictures: null,
        },
        {
          material_id: "excluded",
          page_number: 1,
          units: [{ markdown: "Hidden.", label: "content" }],
          pictures: [],
        },
      ],
      kcs: [
        {
          id: "kc",
          course_id: COURSE,
          name: "KC",
          description: ".",
          origin: "content",
          position: 0,
          retired_at: null,
        },
      ],
      kc_sources: [
        { kc_id: "kc", chunk_id: "c-script", course_id: COURSE },
        { kc_id: "kc", chunk_id: "c-excluded", course_id: COURSE },
      ],
      prerequisite_links: [] as FakeRow[],
      exercises: [
        exercise("sheet", null, 0),
        exercise("old", "old", 1),
        exercise("reserved", "reserved", 2),
        exercise("excluded", null, 3),
      ],
      exercise_kcs: ["sheet", "old", "reserved", "excluded"].map((id) => ({
        exercise_id: id,
        kc_id: "kc",
        course_id: COURSE,
      })),
      exercise_chunks: [] as FakeRow[],
    },
    functions: {
      // The search finds every chunk.
      match_chunks: (_args, tables) =>
        tables.chunks.map((chunk) => ({ id: chunk.id })),
    },
  }) as unknown as Supabase;
}

describe("loadSources", () => {
  test("leaves out excluded Materials and the Exercises of Reserved exams", async () => {
    const sources = await loadSources(db(), COURSE, ["kc"]);

    expect(sources.materials).toEqual([
      { id: "script", short: "M1", name: "script" },
      { id: "exam", short: "M2", name: "exam" },
    ]);
    expect(sources.pages).toEqual([
      { materialId: "script", page: 3, text: "Page 3.", pictures: [] },
    ]);
    expect(
      sources.exercises.map((e) => [e.id, e.statement, e.oldExam]),
    ).toEqual([
      ["sheet", "Text of q-sheet.", false],
      ["old", "Text of q-old.", true],
    ]);
  });
});

describe("searchSources", () => {
  test("finds no passage of excluded Materials or Reserved exams", async () => {
    const found = await searchSources(db(), COURSE, "What is a KC?");

    expect(found.passages.map((p) => p.text)).toEqual([
      "Text of c-script.",
      "Text of q-sheet.",
      "Text of q-old.",
    ]);
  });
});

describe("a Reserved exam and its Mock exam (#630)", () => {
  const run = (handedIn: string | null): FakeRow => ({
    id: "run",
    course_id: COURSE,
    exam_id: "reserved",
    handed_in_at: handedIn,
  });
  const ids = async (runs: FakeRow[]) =>
    (await loadSources(db(runs), COURSE, ["kc"])).exercises.map((e) => e.id);

  test("stays unseen while its run is not handed in, and is read like any old exam after", async () => {
    expect(await ids([run(null)])).toEqual(["sheet", "old"]);
    expect(await ids([run("2026-12-14T10:00:00Z")])).toEqual([
      "sheet",
      "old",
      "reserved",
    ]);
  });

  test("only the preparation of its Mock exam reads it while unseen", async () => {
    const exam = await loadExamSources(db(), COURSE, "reserved");

    expect(exam.exercises.map((e) => [e.id, e.statement])).toEqual([
      ["reserved", "Text of q-reserved."],
    ]);
    expect(exam.pages.map((p) => p.text)).toEqual(["Page 3."]);
  });
});
