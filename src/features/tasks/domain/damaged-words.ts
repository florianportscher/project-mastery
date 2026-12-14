const WORD = /\p{L}+/gu;

/** The word without its non-ASCII letters: "Körper" as "Krper". */
const stripped = (word: string) => word.replace(/[^\x00-\x7f]/g, "");

/**
 * The words of `text` that are damaged: not a word of the Course's text, but
 * equal to one with its non-ASCII letters removed ("Krper" for "Körper").
 * Needs no word list: a language without such letters has no damaged words.
 */
export function damagedWords(text: string, courseText: string): string[] {
  const known = new Set<string>();
  const damage = new Map<string, string>();
  for (const found of courseText.matchAll(WORD)) {
    const word = found[0].toLowerCase();
    known.add(word);
    const lost = stripped(word);
    if (lost !== word && lost.length > 1) damage.set(lost, word);
  }
  const damaged = new Set<string>();
  for (const found of text.matchAll(WORD)) {
    const word = found[0].toLowerCase();
    if (!known.has(word) && damage.has(word)) damaged.add(found[0]);
  }
  return [...damaged];
}
