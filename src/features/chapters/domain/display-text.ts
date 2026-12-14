import { markedRuns } from "@/features/chapters/domain/marks";
import {
  referencesIn,
  withoutMissingMaterials,
} from "@/features/chapters/domain/references";

/**
 * A stored chapter as the page shows it: what points to a deleted Material
 * is gone, the sentences changed since the text before carry `<mark>`, the
 * `[added]` marker becomes a link to `ADDED_URL`, and the
 * references become links the page's renderers recognise
 * (`https://source.local/<material>/<page>[/<picture>]`), because the
 * Markdown renderer blocks a link that is no URL.
 */

/** The host of the links a chapter's references become. */
const SOURCE_HOST = "https://source.local";

/** The link the `[added]` marker becomes; the page draws it as a small mark. */
export const ADDED_URL = "https://added.local/";

const ADDED = /[ \t]*\[added\]/g;

const REFERENCE =
  /(!?\[(?:[^\]\\]|\\.)*\])\(([A-Za-z0-9-]+)#(\d+(?:\/\d+)?)\)/g;

/** What a reference link points at, or null for any other URL. */
export function parseSourceUrl(
  url: string | undefined,
): { materialId: string; page: number; picture: number | null } | null {
  const match = new RegExp(
    `^${SOURCE_HOST}/([A-Za-z0-9-]+)/(\\d+)(?:/(\\d+))?$`,
  ).exec(url ?? "");
  if (!match) return null;
  return {
    materialId: match[1]!,
    page: Number(match[2]),
    picture: match[3] === undefined ? null : Number(match[3]),
  };
}

/** The pictures a text shows, with the pages they stand on, once each. */
export function picturesShown(text: string) {
  const seen = new Map<
    string,
    { materialId: string; page: number; picture: number }
  >();
  for (const ref of referencesIn(text)) {
    if (ref.picture === null) continue;
    seen.set(`${ref.material}/${ref.page}/${ref.picture}`, {
      materialId: ref.material,
      page: ref.page,
      picture: ref.picture,
    });
  }
  return [...seen.values()];
}

const SPECIAL = /[$|<>`\\]|\]\(/;
const BLOCK_PREFIX = /^(\s*(?:>\s*)*(?:[-*+]\s+|\d+\.\s+|#{1,6}\s+)?)/;
const FENCE = /^\s*(?:>\s*)*(```|~~~)/;

/** Whether each line of `text` may carry a mark: plain words, outside code. */
function markableLines(text: string): boolean[] {
  let fence: string | null = null;
  return text.split("\n").map((line) => {
    const mark = FENCE.exec(line)?.[1];
    const inside = fence !== null || mark !== undefined;
    if (mark && fence === null) fence = mark;
    else if (mark === fence) fence = null;
    return !inside && !SPECIAL.test(line);
  });
}

/**
 * `text` with `<mark>` around the words that differ from `before`, line by
 * line. A line with a formula, a link, a table or code stays unmarked, so
 * the Markdown around it keeps working.
 */
export function withMarks(before: string, text: string): string {
  const markable = markableLines(text);
  let line = 0;
  let out = "";
  for (const run of markedRuns(before, text)) {
    const pieces = run.text.split("\n");
    pieces.forEach((piece, index) => {
      if (index > 0) {
        out += "\n";
        line += 1;
      }
      const atLineStart = index > 0 || out === "" || out.endsWith("\n");
      const lead = (atLineStart ? BLOCK_PREFIX : /^\s*/).exec(piece)![0];
      const rest = piece.slice(lead.length);
      const body = rest.trimEnd();
      out +=
        !run.changed || !markable[line] || body === ""
          ? piece
          : `${lead}<mark>${body}</mark>${rest.slice(body.length)}`;
    });
  }
  return out;
}

/** Stored text to the text the page renders. */
export function displayText({
  text,
  previousText,
  materialIds,
}: {
  text: string;
  /** The text before the last change, to mark the difference; null for none. */
  previousText: string | null;
  /** The Course's Materials that still exist. */
  materialIds: ReadonlySet<string>;
}): string {
  const present = withoutMissingMaterials(text, materialIds);
  const marked =
    previousText === null
      ? present
      : withMarks(withoutMissingMaterials(previousText, materialIds), present);
  return marked
    .replaceAll(REFERENCE, `$1(${SOURCE_HOST}/$2/$3)`)
    .replaceAll(ADDED, `[†](${ADDED_URL})`);
}

/** A fenced `svg` block of the text, or the text around such blocks. */
export type TextPart =
  { kind: "markdown"; text: string } | { kind: "svg"; svg: string };

/** Splits the text at its top-level `svg` code blocks, which are shown as images. */
export function textParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(
    /^```svg[^\n]*\n([\s\S]*?)\n```[ \t]*$/gm,
  )) {
    parts.push({ kind: "markdown", text: text.slice(last, match.index) });
    parts.push({ kind: "svg", svg: match[1]! });
    last = match.index + match[0].length;
  }
  parts.push({ kind: "markdown", text: text.slice(last) });
  return parts.filter((part) => part.kind === "svg" || part.text.trim() !== "");
}
