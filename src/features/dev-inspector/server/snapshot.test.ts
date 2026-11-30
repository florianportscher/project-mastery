// @vitest-environment node
import { describe, expect, test, vi } from "vitest";
import { fakeSupabase, type FakeRow } from "@/lib/supabase/testing";

/**
 * The developer view's units are the build's units: an exercise batch
 * whose extraction failed stores no Exercises, yet the build formed it from
 * the stored grouping and the check report names it.
 */

const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";
const chunk = (id: string, label: string, position: number, page: number) => ({
  id,
  course_id: COURSE,
  material_id: "sheet",
  heading: null,
  markdown: `Markdown of ${id}`,
  label,
  position,
  page_from: page,
  page_to: page,
});
const chunks = [
  chunk("q1", "exercise", 0, 1),
  chunk("s1", "solution", 1, 1),
  chunk("q2", "exercise", 2, 2),
];

const db = fakeSupabase({
  tables: {
    materials: [
      { id: "sheet", course_id: COURSE, name: "Sheet", position: 0 },
    ] as FakeRow[],
    chunks: chunks as FakeRow[],
    knowledge_map_builds: [
      {
        course_id: COURSE,
        exercise_groups: {
          exercises: [
            { questionChunkIds: ["q1"], solutionChunkIds: ["s1"] },
            { questionChunkIds: ["q2"], solutionChunkIds: [] },
          ],
          fallback: false,
        },
        exercise_grouping_hash: "hash",
      },
    ] as FakeRow[],
  },
  functions: {
    course_build_snapshot: () => ({
      course: { id: COURSE, name: "Course", language: null },
      materials: [{ id: "sheet", name: "Sheet", position: 0 }],
      pages: [],
      chunks: chunks.map((c) => ({
        id: c.id,
        materialId: c.material_id,
        heading: c.heading,
        position: c.position,
        label: c.label,
        pageFrom: c.page_from,
        pageTo: c.page_to,
        chars: c.markdown.length,
      })),
      // The exercise extraction failed: nothing stored.
      extractions: [],
      kcs: [],
      prerequisites: [],
      exercises: [],
      exams: [],
      exerciseKcs: [],
      topics: [],
      build: {
        status: "built",
        checkReport: { unitsNotExtracted: ["Sheet p. 1–2"] },
      },
    }),
  },
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));

const { getCourseInspection } = await import("./snapshot");

describe("getCourseInspection", () => {
  test("shows an exercise batch the build formed but could not extract", async () => {
    const inspection = await getCourseInspection(COURSE);

    expect(inspection?.units).toEqual([
      expect.objectContaining({
        key: "sheet/exercise/0",
        title: "Sheet p. 1–2",
        chunkIds: ["q1", "q2"],
        extraction: null,
      }),
    ]);
    expect(inspection?.flags.unitsInReport.get("sheet/exercise/0")).toEqual([
      "unit not extracted",
    ]);
  });
});
