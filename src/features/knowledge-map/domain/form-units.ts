import { exerciseBatches } from "@/features/knowledge-map/domain/exercise-groups";
import {
  teachingBatches,
  UNIT_CHARS,
} from "@/features/knowledge-map/domain/teaching-batches";

/**
 * The units of a Course: the teaching batches and exercise batches the
 * extraction calls read. The build and the developer view both form them
 * here, from chunk rows and Exercises with their lengths, so they cut the
 * same batches.
 */

/**
 * A text's length in characters, counted as Postgres `length()` counts them
 * (code points, so 𝑥 is one), which is how a stored chunk's length is known
 * elsewhere.
 */
export function characters(text: string): number {
  return Array.from(text).length;
}

export type UnitChunk = {
  id: string;
  materialId: string;
  /** `content`, `exercise` or `solution`. */
  label: string;
  /** Reading order within its Material. */
  position: number;
  heading: string | null;
  /** Its Markdown's length in `characters`. */
  chars: number;
};

/** A stored Exercise: its question and solution chunks. */
export type UnitExercise = {
  questionChunkIds: string[];
  solutionChunkIds: string[];
};

export type FormedUnit = {
  kind: "content" | "exercise";
  materialId: string;
  /** 0-based, among the Material's batches of that kind. */
  batch: number;
  /**
   * A teaching batch's chunks; an exercise batch's Exercises, each by its
   * first question chunk.
   */
  chunkIds: string[];
  /** An exercise batch's Exercises, without the chunks gone. */
  exercises?: UnitExercise[];
};

/** The characters of chunks joined by a blank line each. */
const joinedChars = (lengths: readonly number[]) =>
  lengths.reduce((sum, n) => sum + n, 0) + 2 * Math.max(0, lengths.length - 1);

/**
 * The units of the chunks and Exercises, in Course order: each Material's
 * teaching batches (`teachingBatches`) by `materialIds`, then the exercise
 * batches (`exerciseBatches`) of the Exercises in the order given. An
 * Exercise counts its statement and its solution, each as its chunks joined
 * by a blank line. A chunk gone is left out, and so is an Exercise left
 * without a question chunk.
 */
export function formUnits({
  materialIds,
  chunks,
  exercises,
}: {
  materialIds: readonly string[];
  chunks: readonly UnitChunk[];
  exercises: readonly UnitExercise[];
}): FormedUnit[] {
  const chunkOf = new Map(chunks.map((chunk) => [chunk.id, chunk]));
  const teaching = materialIds.flatMap((materialId) =>
    teachingBatches(
      chunks
        .filter(
          (chunk) =>
            chunk.materialId === materialId && chunk.label === "content",
        )
        .toSorted((a, b) => a.position - b.position),
    ).map((chunkIds, batch): FormedUnit => ({
      kind: "content",
      materialId,
      batch,
      chunkIds,
    })),
  );

  const present = exercises.flatMap((exercise) => {
    const have = (ids: string[]) => ids.filter((id) => chunkOf.has(id));
    const questionChunkIds = have(exercise.questionChunkIds);
    const solutionChunkIds = have(exercise.solutionChunkIds);
    const first = chunkOf.get(questionChunkIds[0] ?? "");
    if (!first) return [];
    const lengths = (ids: string[]) => ids.map((id) => chunkOf.get(id)!.chars);
    return [
      {
        material: first.materialId,
        chars:
          joinedChars(lengths(questionChunkIds)) +
          (solutionChunkIds.length > 0
            ? joinedChars(lengths(solutionChunkIds))
            : 0),
        exercise: { questionChunkIds, solutionChunkIds },
        id: first.id,
      },
    ];
  });
  const batchesOf = new Map<string, number>();
  const practice = exerciseBatches(present, UNIT_CHARS).map(
    (items): FormedUnit => {
      const materialId = items[0]!.material;
      const batch = batchesOf.get(materialId) ?? 0;
      batchesOf.set(materialId, batch + 1);
      return {
        kind: "exercise",
        materialId,
        batch,
        chunkIds: items.map((item) => item.id),
        exercises: items.map((item) => item.exercise),
      };
    },
  );
  return [...teaching, ...practice];
}
