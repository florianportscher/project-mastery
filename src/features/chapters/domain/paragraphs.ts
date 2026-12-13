/**
 * A chapter's paragraphs, which calls see numbered and replace by number,
 * so code swaps only those and the rest stays as it is. A paragraph is a
 * run of lines between blank lines; a fenced code block, such as a
 * drawing, stays whole.
 */

const FENCE = /^\s*(```|~~~)/;

export function paragraphsOf(text: string): string[] {
  const paragraphs: string[] = [];
  let lines: string[] = [];
  let fence: string | null = null;
  const flush = () => {
    if (lines.length > 0) paragraphs.push(lines.join("\n"));
    lines = [];
  };
  for (const line of text.split("\n")) {
    const mark = FENCE.exec(line)?.[1];
    if (fence === null && line.trim() === "") {
      flush();
      continue;
    }
    lines.push(line);
    if (mark && fence === null) fence = mark;
    else if (mark === fence) fence = null;
  }
  flush();
  return paragraphs;
}

function joinParagraphs(paragraphs: readonly string[]): string {
  return paragraphs.filter((p) => p.trim() !== "").join("\n\n");
}

/** The text for a call: each paragraph after its number, as `[3] …`. */
export function numberedParagraphs(text: string): string {
  return paragraphsOf(text)
    .map((paragraph, index) => `[${index + 1}] ${paragraph}`)
    .join("\n\n");
}

/** A paragraph's new text, by its number from 1. */
export type ParagraphChange = { number: number; text: string };

/**
 * The text with the numbered paragraphs replaced; a number the text does
 * not have is ignored, and an empty text removes its paragraph.
 */
export function swapParagraphs(
  text: string,
  changes: readonly ParagraphChange[],
): string {
  const paragraphs = paragraphsOf(text);
  for (const { number, text: replacement } of changes) {
    if (number < 1 || number > paragraphs.length) continue;
    paragraphs[number - 1] = replacement.trim();
  }
  return joinParagraphs(paragraphs);
}
