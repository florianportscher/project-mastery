import type { Passage } from "@/features/tutoring/domain/passages";

/** Words in a row that count as one phrase. */
const PHRASE = 4;

/**
 * The phrases of some passages, to tell whether two texts print the same. A
 * text read twice has nearly all of them in common, also when some words were
 * read in another way.
 */
export function phrasesOf(
  passages: ReadonlyArray<Pick<Passage, "markdown">>,
): Set<string> {
  const words = passages.flatMap(
    ({ markdown }) => markdown.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [],
  );
  return new Set(
    words
      .slice(0, Math.max(0, words.length - PHRASE + 1))
      .map((_, index) => words.slice(index, index + PHRASE).join(" ")),
  );
}

/** Enough to tell the same exam, read twice, from one of another year. */
const SKETCH = 48;
const LEAST_SKETCH = 12;
const SAME_SKETCH = 0.4;

/** A short number for a text (FNV-1a). */
function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  }
  return hash >>> 0;
}

/**
 * A few phrases of a text as numbers, always the same ones for the same text:
 * enough to know it again, and nothing to read. Empty when it is too short.
 */
export const sketchOf = (phrases: ReadonlySet<string>): string =>
  phrases.size < LEAST_SKETCH
    ? ""
    : [...phrases]
        .map(hashOf)
        .toSorted((a, b) => a - b)
        .slice(0, SKETCH)
        .map((hash) => hash.toString(36))
        .join(" ");

/** Whether two sketches are of the same text, as far as they show it. */
export function isSameSketch(one = "", other = ""): boolean {
  if (!one || !other) return false;
  const [a, b] = [one, other].map((sketch) => new Set(sketch.split(" "))) as [
    Set<string>,
    Set<string>,
  ];
  const lowest = [...a.union(b)]
    .toSorted((x, y) => parseInt(x, 36) - parseInt(y, 36))
    .slice(0, SKETCH);
  const both = lowest.filter((hash) => a.has(hash) && b.has(hash)).length;
  return both / lowest.length >= SAME_SKETCH;
}
