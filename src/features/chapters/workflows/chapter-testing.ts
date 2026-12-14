import { MockLanguageModelV4 } from "ai/test";
import { mockTextModel } from "@/lib/ai/testing";
import { MATERIALS_BUCKET } from "@/lib/supabase/buckets";
import { fakeSupabase, type FakeRow } from "@/lib/supabase/testing";

/**
 * Test helpers for the chapter workflow in-process: the admin client as a
 * `fakeSupabase` with one Course, one KC from page 12 of a Material, an
 * Exercise on it and a chapter to write; and a `tutoring` mock that answers
 * each call by its instructions.
 */

export const STUDENT = "11111111-1111-1111-1111-111111111111";
export const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";
export const MATERIAL = "aaaaaaaa-0000-4000-8000-000000000001";
export const CHAPTER = "eeeeeeee-0000-4000-8000-000000000001";
export const KC = "cccccccc-0000-4000-8000-000000000001";

export function createChapterDb() {
  const db = fakeSupabase({
    userId: STUDENT,
    tables: {
      courses: [
        { id: COURSE, owner: STUDENT, name: "Statistics", language: null },
      ],
      materials: [
        {
          id: MATERIAL,
          owner: STUDENT,
          course_id: COURSE,
          name: "Script",
          position: 0,
          parse_status: "parsed",
          language: "English",
          media_type: "image/png",
          storage_path: `${STUDENT}/${COURSE}/${MATERIAL}`,
        },
      ],
      material_pages: [
        {
          material_id: MATERIAL,
          page_number: 12,
          units: [
            { markdown: "p-value: probability under H0.", label: "content" },
          ],
          pictures: [
            {
              description: "A curve",
              box: { left: 1, top: 1, right: 9, bottom: 9 },
            },
          ],
        },
      ],
      chunks: [
        {
          id: "chunk-1",
          course_id: COURSE,
          material_id: MATERIAL,
          position: 0,
          page_from: 12,
          page_to: 12,
          markdown: "p-value: probability under H0.",
          heading: null,
          label: "content",
        },
        {
          id: "chunk-2",
          course_id: COURSE,
          material_id: MATERIAL,
          position: 1,
          page_from: 13,
          page_to: 13,
          markdown: "Exercise: test a coin.",
          heading: null,
          label: "exercise",
        },
      ],
      kcs: [
        {
          id: KC,
          course_id: COURSE,
          name: "p-value",
          description: "What a p-value says.",
          origin: "content",
          position: 0,
          retired_at: null,
        },
      ],
      kc_sources: [{ kc_id: KC, chunk_id: "chunk-1", course_id: COURSE }],
      prerequisite_links: [] as FakeRow[],
      exercises: [
        {
          id: "exercise-1",
          course_id: COURSE,
          question_chunk_id: "chunk-2",
          difficulty: 1,
          final_answers: null,
          exam_id: null,
          position: 0,
        },
      ],
      exercise_kcs: [
        { exercise_id: "exercise-1", kc_id: KC, course_id: COURSE },
      ],
      exercise_chunks: [
        {
          exercise_id: "exercise-1",
          chunk_id: "chunk-2",
          role: "question",
          position: 0,
          course_id: COURSE,
        },
      ],
      exams: [] as FakeRow[],
      briefs: [] as FakeRow[],
      brief_excluded_materials: [] as FakeRow[],
      chapters: [
        {
          id: CHAPTER,
          owner: STUDENT,
          course_id: COURSE,
          text: "",
          previous_text: null,
          version: 0,
          status: "writing",
          created_at: "2026-12-14T09:00:00Z",
        },
      ],
      chapter_kcs: [
        { chapter_id: CHAPTER, course_id: COURSE, kc_id: KC, position: 0 },
      ],
      graphs: [] as FakeRow[],
      topics: [] as FakeRow[],
      topic_kcs: [] as FakeRow[],
      sessions: [] as FakeRow[],
      tasks: [] as FakeRow[],
      answers: [] as FakeRow[],
      ai_usage: [] as FakeRow[],
    },
    foreignKeys: {
      chapter_kcs: { kc_id: "kcs", chapter_id: "chapters" },
      answers: { task_id: "tasks" },
      topic_kcs: { topic_id: "topics" },
    },
    primaryKeys: { graphs: ["course_id"] },
    defaults: {
      ai_usage: () => ({ created_at: new Date().toISOString() }),
      graphs: () => ({ owner: STUDENT, comparison: null }),
    },
  });
  db.files.seed(MATERIALS_BUCKET, `${STUDENT}/${COURSE}/${MATERIAL}`, {
    body: new Uint8Array([1, 2, 3]),
    contentType: "image/png",
  });
  return db;
}

export type ChapterDb = ReturnType<typeof createChapterDb>;

/** A chapter that cites page 12 and shows its picture. */
export const WRITTEN = [
  "A coin shows heads 9 times ([p. 12](M1#12)).",
  "![The curve](M1#12/1)",
  "**How many?**",
  "<details><summary>Answer</summary>\n\nUp to 5.\n\n</details>",
].join("\n\n");

type CheckClaim = {
  paragraph: number;
  verdict: "right" | "wrong";
  correction: string | null;
};

/** What the mocks answer, and the prompts and files each call got. */
export type ChapterCalls = {
  chapter?: string;
  check?: CheckClaim[] | Error;
  fix?: Array<{ number: number; text: string }>;
  ask?: { reply: string; paragraphs: Array<{ number: number; text: string }> };
  graph?: unknown;
};

const structured = (value: unknown) => mockTextModel(JSON.stringify(value));

/** One `tutoring` mock for the chapter's calls, telling them apart by their instructions. */
export function chapterModels(calls: ChapterCalls) {
  const seen: Array<{ call: string; prompt: unknown }> = [];
  const pick = (system: string) => {
    if (system.startsWith("You write one chapter")) {
      return ["chapter", mockTextModel(calls.chapter ?? WRITTEN)] as const;
    }
    if (system.startsWith("You check")) {
      if (calls.check instanceof Error) return ["check", calls.check] as const;
      const claims = (calls.check ?? []).map((claim) => ({
        kind: "calculation",
        claim: "Something.",
        workedOut: "Worked out.",
        ...claim,
      }));
      return ["check", structured({ claims })] as const;
    }
    if (system.startsWith("A Student reads a chapter")) {
      const ask = calls.ask ?? { reply: "Because.", paragraphs: [] };
      return ["ask", structured(ask)] as const;
    }
    if (system.startsWith("A Student builds a concept graph")) {
      return [
        "graph",
        structured(calls.graph ?? { wrong: [], missing: [] }),
      ] as const;
    }
    return ["fix", structured({ paragraphs: calls.fix ?? [] })] as const;
  };
  const model = new MockLanguageModelV4({
    doStream: async (options) => {
      const system = String(
        options.prompt.find((m) => m.role === "system")?.content ?? "",
      );
      const [call, answer] = pick(system);
      seen.push({ call, prompt: options.prompt });
      if (answer instanceof Error) throw answer;
      return answer.doStream(options);
    },
  });
  return { model, seen };
}
