import "server-only";
import { z } from "zod";
import { loadExcludedMaterialIds } from "@/features/brief/server";
import {
  loadChunkSources,
  searchChunks,
  type PagePicture,
} from "@/features/ingestion/server";
import { loadStoredMap, type AnswerKey } from "@/features/knowledge-map/server";
import { allRows } from "@/lib/supabase/all-rows";
import { failed } from "@/lib/supabase/failed";
import { inSlices } from "@/lib/supabase/in-slices";
import type { Supabase } from "@/lib/supabase/types";

/**
 * The one way every tutoring call reaches the Materials and Exercises
 * (#624, rule 4): it leaves out the Materials the Brief excludes and the
 * Exercises of Reserved exams.
 */

/** A Material a call may cite, by its short name for the call. */
type SourceMaterial = { id: string; short: string; name: string };

/** One page of a Material: its text and the pictures on it, in order. */
type SourcePage = {
  materialId: string;
  page: number;
  text: string;
  pictures: PagePicture[];
};

type SourceExercise = {
  id: string;
  /** Every KC it tests, the ones not asked for included. */
  kcIds: string[];
  statement: string;
  /** The printed solution; null without one. */
  solution: string | null;
  /** Its final results as the map build read them; null without any. */
  finalAnswers: AnswerKey[] | null;
  /** The pictures on its pages, any of which may belong to it. */
  pictures: Array<{ ref: string; description: string }>;
  oldExam: boolean;
};

export type CourseSources = {
  /** Every parsed Material not excluded, M1, M2, … in Course order. */
  materials: SourceMaterial[];
  /** The pages the KCs come from, in Course order. */
  pages: SourcePage[];
  /** The Exercises that test any of the KCs, in map order. */
  exercises: SourceExercise[];
};

const storedUnitsSchema = z.array(
  z.object({ markdown: z.string(), label: z.string() }),
);
const storedPicturesSchema = z
  .array(
    z.object({
      description: z.string(),
      box: z.object({
        left: z.number(),
        top: z.number(),
        right: z.number(),
        bottom: z.number(),
      }),
    }),
  )
  .nullable()
  .catch(null);

/**
 * The Materials, pages and Exercises of `kcIds` in a Course, read on the
 * admin client or a Student's session client.
 */
export async function loadSources(
  supabase: Supabase,
  courseId: string,
  kcIds: readonly string[],
): Promise<CourseSources> {
  const [map, excludedIds, materialRows, reservedRows] = await Promise.all([
    loadStoredMap(supabase, courseId),
    loadExcludedMaterialIds(supabase, courseId),
    supabase
      .from("materials")
      .select("id, name")
      .eq("course_id", courseId)
      .eq("parse_status", "parsed")
      .order("position")
      .order("id"),
    allRows("Loading the Reserved exams", (from, to) =>
      supabase
        .from("exams")
        .select("id")
        .eq("course_id", courseId)
        .eq("reserved", true)
        .order("id")
        .range(from, to),
    ),
  ]);
  if (materialRows.error) failed("Loading the Materials", materialRows.error);
  const excluded = new Set(excludedIds);
  const materials = materialRows.data
    .filter((material) => !excluded.has(material.id))
    .map((material, index) => ({
      id: material.id,
      short: `M${index + 1}`,
      name: material.name,
    }));
  const allowed = new Set(materials.map((material) => material.id));
  const reserved = new Set(reservedRows.map((exam) => exam.id));
  const wanted = new Set(kcIds);

  const exercises = map.exercises.filter(
    (exercise) =>
      exercise.kcs.some((kc) => wanted.has(kc)) &&
      !reserved.has(exercise.examId ?? ""),
  );
  const chunks = await loadChunkSources(supabase, [
    ...map.kcs.filter((kc) => wanted.has(kc.id)).flatMap((kc) => kc.sources),
    ...exercises.flatMap((e) => [...e.questionChunks, ...e.solutionChunks]),
  ]);
  const chunk = new Map(
    chunks
      .filter((c) => allowed.has(c.materialId))
      .map((c) => [c.id, c] as const),
  );
  const textOf = (ids: readonly string[]) =>
    ids.flatMap((id) => chunk.get(id)?.markdown ?? []).join("\n\n");

  const kcChunks = map.kcs
    .filter((kc) => wanted.has(kc.id))
    .flatMap((kc) => kc.sources.flatMap((id) => chunk.get(id) ?? []));
  const pages = await loadPages(
    supabase,
    kcChunks.flatMap((c) =>
      Array.from({ length: c.pageTo - c.pageFrom + 1 }, (_, i) => ({
        materialId: c.materialId,
        page: c.pageFrom + i,
      })),
    ),
  );
  const pagesOf = (chunkIds: readonly string[]) =>
    chunkIds.flatMap((id) => {
      const c = chunk.get(id);
      if (!c) return [];
      return Array.from({ length: c.pageTo - c.pageFrom + 1 }, (_, i) => ({
        materialId: c.materialId,
        page: c.pageFrom + i,
      }));
    });
  const exercisePages = new Map<string, SourcePage>(
    (
      await loadPages(
        supabase,
        exercises.flatMap((e) => pagesOf(e.questionChunks)),
      )
    ).map((page) => [`${page.materialId}#${page.page}`, page] as const),
  );
  const picturesOf = (chunkIds: readonly string[]) =>
    [
      ...new Set(pagesOf(chunkIds).map((p) => `${p.materialId}#${p.page}`)),
    ].flatMap((key) =>
      (exercisePages.get(key)?.pictures ?? []).map((picture, index) => ({
        ref: `${key}/${index + 1}`,
        description: picture.description,
      })),
    );

  const order = new Map(materials.map((m, index) => [m.id, index]));
  return {
    materials,
    pages: pages.toSorted(
      (a, b) =>
        order.get(a.materialId)! - order.get(b.materialId)! || a.page - b.page,
    ),
    exercises: exercises.flatMap((exercise) => {
      const statement = textOf(exercise.questionChunks);
      if (!statement) return [];
      return [
        {
          id: exercise.id,
          kcIds: exercise.kcs,
          statement,
          solution: textOf(exercise.solutionChunks) || null,
          finalAnswers: exercise.finalAnswers ?? null,
          pictures: picturesOf(exercise.questionChunks),
          oldExam: exercise.oldExam === true,
        },
      ];
    }),
  };
}

/** A passage of the Materials a search found. */
type FoundPassage = {
  materialId: string;
  pageFrom: number;
  pageTo: number;
  text: string;
};

/**
 * The passages of the Course's Materials nearest to `query` by meaning,
 * nearest first, without excluded Materials and Reserved exams, with the
 * Materials they may cite. On the Student's session client, which the
 * search's embedding is metered for. Throws at the Daily limit.
 */
export async function searchSources(
  supabase: Supabase,
  courseId: string,
  query: string,
): Promise<{ materials: SourceMaterial[]; passages: FoundPassage[] }> {
  const [map, excludedIds, materialRows, reservedRows] = await Promise.all([
    loadStoredMap(supabase, courseId),
    loadExcludedMaterialIds(supabase, courseId),
    supabase
      .from("materials")
      .select("id, name")
      .eq("course_id", courseId)
      .eq("parse_status", "parsed")
      .order("position")
      .order("id"),
    supabase
      .from("exams")
      .select("id")
      .eq("course_id", courseId)
      .eq("reserved", true),
  ]);
  if (materialRows.error) failed("Loading the Materials", materialRows.error);
  if (reservedRows.error)
    failed("Loading the Reserved exams", reservedRows.error);
  const excluded = new Set(excludedIds);
  const materials = materialRows.data
    .filter((material) => !excluded.has(material.id))
    .map((material, index) => ({
      id: material.id,
      short: `M${index + 1}`,
      name: material.name,
    }));
  const allowed = new Set(materials.map((material) => material.id));
  const reserved = new Set(reservedRows.data.map((exam) => exam.id));
  const reservedChunks = new Set(
    map.exercises
      .filter((exercise) => reserved.has(exercise.examId ?? ""))
      .flatMap((e) => [...e.questionChunks, ...e.solutionChunks]),
  );
  const found = await searchChunks(supabase, courseId, query, reservedChunks);
  return {
    materials,
    passages: found
      .filter((chunk) => allowed.has(chunk.materialId))
      .map((chunk) => ({
        materialId: chunk.materialId,
        pageFrom: chunk.pageFrom,
        pageTo: chunk.pageTo,
        text: chunk.markdown,
      })),
  };
}

async function loadPages(
  supabase: Supabase,
  wanted: Array<{ materialId: string; page: number }>,
): Promise<SourcePage[]> {
  const keys = new Set(wanted.map((p) => `${p.materialId}#${p.page}`));
  const rows = await inSlices(
    "Loading the pages",
    [...new Set(wanted.map((p) => p.materialId))],
    (ids) =>
      supabase
        .from("material_pages")
        .select("material_id, page_number, units, pictures")
        .in("material_id", ids)
        .in("page_number", [...new Set(wanted.map((p) => p.page))]),
  );
  return rows
    .filter((row) => keys.has(`${row.material_id}#${row.page_number}`))
    .map((row) => ({
      materialId: row.material_id,
      page: row.page_number,
      text: storedUnitsSchema
        .catch([])
        .parse(row.units)
        .filter((unit) => unit.label !== "admin")
        .map((unit) => unit.markdown)
        .join("\n\n"),
      pictures: storedPicturesSchema.parse(row.pictures) ?? [],
    }));
}
