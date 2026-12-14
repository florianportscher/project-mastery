import "server-only";
import {
  ownStartSchema,
  ownStartSettings,
  type OwnStartInput,
  type OwnStartOutput,
} from "@/features/chapters/ai/own-start";
import { displayText } from "@/features/chapters/domain/display-text";
import { toStoredReferences } from "@/features/chapters/domain/references";
import { pagesLabel } from "@/features/courses/server";
import { loadCourseLanguage } from "@/features/ingestion/server";
import { searchSources } from "@/features/plan/server";
import { checkDailyLimit, meteredStream } from "@/features/usage/server";
import { MATERIALS_BUCKET } from "@/lib/supabase/buckets";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/**
 * Starting with something of their own (#628): the `own-start` call answers
 * the Student's question from the passages a search finds in their
 * Materials, or reads an exercise from their photo, and names the KCs it
 * is about. Runs on the Student's session client while they wait; nothing
 * is stored.
 */

export type OwnStartOutcome =
  /** The reply as the page shows it, with the Materials its links point to. */
  | {
      kind: "reply";
      reply: string;
      materials: Array<{ id: string; name: string }>;
      kcIds: string[];
    }
  | { kind: "exercise"; statement: string; kcIds: string[] }
  | { kind: "daily-limit" }
  | { kind: "failed" };

type Scope = { studentId: string; courseId: string };

/** Answers the Student's own question from their Materials. */
export async function askOwnQuestion(
  supabase: Supabase,
  scope: Scope,
  question: string,
): Promise<OwnStartOutcome> {
  if ((await checkDailyLimit(supabase)).level === "reached")
    return { kind: "daily-limit" };
  let found;
  try {
    found = await searchSources(supabase, scope.courseId, question);
  } catch (error) {
    console.warn("Searching the Materials failed:", error);
    return { kind: "failed" };
  }
  const short = new Map(found.materials.map((m) => [m.id, m]));
  const passages = found.passages.flatMap((passage) => {
    const material = short.get(passage.materialId);
    if (!material) return [];
    return [
      {
        ref: `${material.short}#${passage.pageFrom}`,
        label: `${material.name}, ${pagesLabel(passage.pageFrom, passage.pageTo)}`,
        text: passage.text,
      },
    ];
  });
  const outcome = await callOwnStart(supabase, scope, { question, passages });
  if (outcome.kind !== "answer") return outcome;
  return {
    kind: "reply",
    reply: displayText({
      text: toStoredReferences(outcome.output.reply.trim(), found.materials),
      previousText: null,
      materialIds: new Set(found.materials.map((m) => m.id)),
    }),
    materials: found.materials.map(({ id, name }) => ({ id, name })),
    kcIds: outcome.kcIds,
  };
}

/**
 * Reads an exercise from the Student's photos, storage paths in their own
 * Course folder. "failed" also when nothing could be read.
 */
export async function readOwnExercise(
  supabase: Supabase,
  scope: Scope,
  paths: readonly string[],
): Promise<OwnStartOutcome> {
  const photos = await Promise.all(
    paths.map(async (path) => {
      const { data, error } = await supabase.storage
        .from(MATERIALS_BUCKET)
        .download(path);
      if (error) failed("Loading a photo", error);
      return {
        bytes: new Uint8Array(await data.arrayBuffer()),
        mediaType: data.type || "image/jpeg",
      };
    }),
  );
  const outcome = await callOwnStart(supabase, scope, { photos });
  if (outcome.kind !== "answer") return outcome;
  const statement = outcome.output.exercise.trim();
  if (!statement) return { kind: "failed" };
  return { kind: "exercise", statement, kcIds: outcome.kcIds };
}

type Asked =
  | {
      question: string;
      passages: Extract<OwnStartInput, { question: string }>["passages"];
    }
  | { photos: Extract<OwnStartInput, { photos: unknown }>["photos"] };

async function callOwnStart(
  supabase: Supabase,
  scope: Scope,
  asked: Asked,
): Promise<
  | { kind: "answer"; output: OwnStartOutput; kcIds: string[] }
  | { kind: "daily-limit" }
  | { kind: "failed" }
> {
  const [kcs, language] = await Promise.all([
    supabase
      .from("kcs")
      .select("id, name, description")
      .eq("course_id", scope.courseId)
      .is("retired_at", null)
      .order("position"),
    loadCourseLanguage(supabase, scope.courseId),
  ]);
  if (kcs.error) failed("Loading the KCs", kcs.error);
  try {
    const result = await meteredStream(
      supabase,
      {
        studentId: scope.studentId,
        task: "tutoring",
        traceName: "own-start",
        metadata: { courseId: scope.courseId },
      },
      {
        ...ownStartSettings({
          language: language.name,
          kcs: kcs.data.map(({ name, description }) => ({ name, description })),
          ...asked,
        }),
        maxRetries: 1,
      },
    );
    if (!result) return { kind: "daily-limit" };
    const output = ownStartSchema.parse(await result.output);
    const kcIds = [
      ...new Set(output.kcs.flatMap((n) => kcs.data[n - 1]?.id ?? [])),
    ];
    return { kind: "answer", output, kcIds };
  } catch (error) {
    console.warn(
      `The own-start call failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { kind: "failed" };
  }
}
