/** A line that only labels space for scratch work, left over from the page. */
const LEFTOVER =
  /^[\s>*_#-]*(?:platz für )?(?:nebenrechnung(?:en)?|scratch work|rough work|brouillon)[\s:*_.-]*$/i;

/**
 * An Exercise's statement as a task shows it: without the blockquote that
 * describes a picture (`> **Figure:** …`) when the picture itself is shown,
 * and without page leftovers such as "Nebenrechnung". What is stored and what
 * the calls read stay as printed.
 */
export function shownStatement(
  statement: string,
  picturesShown: boolean,
): string {
  const kept: string[] = [];
  let described = false;
  for (const line of statement.split("\n")) {
    const quoted = /^\s*>/.test(line);
    if (quoted && picturesShown && /\*\*Figure:\*\*/.test(line)) {
      described = true;
    } else if (!quoted) {
      described = false;
    }
    if (described || LEFTOVER.test(line)) continue;
    kept.push(line);
  }
  return kept
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
