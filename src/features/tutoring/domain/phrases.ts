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
