// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { fakeSupabase, type FakeRow } from "@/lib/supabase/testing";
import type { Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));

const STUDENT = "11111111-1111-1111-1111-111111111111";
const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";
const MATERIAL = "aaaaaaaa-0000-4000-8000-000000000001";
const FILE = `${STUDENT}/${COURSE}/${MATERIAL}`;

let db = fakeSupabase({ tables: {}, userId: STUDENT });
vi.mock("@/lib/auth/user", () => ({ getUser: async () => ({ id: STUDENT }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => db as unknown as Supabase,
}));

const { getMaterialChunks } = await import("./chunk-queries");

beforeEach(() => {
  db = fakeSupabase({
    tables: {
      materials: [
        {
          id: MATERIAL,
          course_id: COURSE,
          name: "Lecture 1",
          media_type: "application/pdf",
          storage_path: FILE,
          parse_status: "parsed",
        },
      ] as FakeRow[],
      chunks: [
        {
          id: "c1",
          material_id: MATERIAL,
          position: 0,
          page_from: 1,
          page_to: 1,
          label: "content",
          markdown: "Plot",
        },
        {
          id: "c2",
          material_id: MATERIAL,
          position: 1,
          page_from: 2,
          page_to: 2,
          label: "content",
          markdown: "Text",
        },
      ] as FakeRow[],
    },
    userId: STUDENT,
  });
  db.files.seed("course-files", FILE, {
    body: new Uint8Array([1]),
    contentType: "application/pdf",
  });
});

test("a Material past the row limit comes back whole, in reading order", async () => {
  const exercises = Array.from({ length: 1200 }, (_, i) => ({
    id: `e${String(i).padStart(4, "0")}`,
    material_id: MATERIAL,
    position: 2 + i,
    page_from: 3,
    page_to: 3,
    label: "exercise",
    markdown: `Exercise ${i}`,
  }));
  const tables = db.tables as Record<string, FakeRow[]>;
  db = fakeSupabase({
    tables: {
      ...tables,
      // Stored against reading order, which the read restores.
      chunks: [...exercises.toReversed(), ...tables.chunks!],
    },
    userId: STUDENT,
    maxRows: 1000,
    maxInValues: 100,
  });

  const material = await getMaterialChunks(MATERIAL);

  expect(material?.chunks).toHaveLength(1202);
  expect(material?.chunks.map((chunk) => chunk.id)).toEqual([
    "c1",
    "c2",
    ...exercises.map((exercise) => exercise.id),
  ]);
});
