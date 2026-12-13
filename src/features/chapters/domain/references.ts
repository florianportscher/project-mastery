/**
 * References from a chapter to its Materials. A call sees and writes short
 * ones, `[p. 22](M1#22)` for a page and `![…](M1#22/1)` for its first
 * picture. They are stored with the Material's id instead, so they survive
 * a change of the call's numbering, and resolved when shown.
 */

/** A Material's id and its short name for a call. */
export type ShortName = { id: string; short: string };

/** One link or picture in a chapter's text. */
export type Reference = {
  /** The short name or the stored id, as the text has it. */
  material: string;
  page: number;
  /** The picture's number on the page, 1 for the first; null for a link. */
  picture: number | null;
  /** The whole Markdown of the link or picture. */
  markdown: string;
};

/** A Markdown link or image whose target is `<material>#<page>[/<picture>]`. */
const REFERENCE =
  /(!?)\[((?:[^\]\\]|\\.)*)\]\(([A-Za-z0-9-]+)#(\d+)(?:\/(\d+))?\)/g;

export function referencesIn(text: string): Reference[] {
  return [...text.matchAll(REFERENCE)].map((match) => ({
    material: match[3]!,
    page: Number(match[4]),
    picture: match[5] === undefined ? null : Number(match[5]),
    markdown: match[0],
  }));
}

function replaceMaterials(text: string, to: Map<string, string>): string {
  return text.replaceAll(
    REFERENCE,
    (whole, bang, label, material, page, picture) => {
      const replaced = to.get(material as string);
      if (replaced === undefined) return whole as string;
      const target = picture === undefined ? page : `${page}/${picture}`;
      return `${bang}[${label}](${replaced}#${target})`;
    },
  );
}

/** The text as stored: short names become Material ids, unknown ones stay. */
export function toStoredReferences(text: string, names: ShortName[]): string {
  return replaceMaterials(text, new Map(names.map((n) => [n.short, n.id])));
}

/** The text as a call sees it: Material ids become short names. */
export function toShortReferences(text: string, names: ShortName[]): string {
  return replaceMaterials(text, new Map(names.map((n) => [n.id, n.short])));
}

/**
 * The stored text without what points to a Material that is gone: such a
 * link keeps only its words, such a picture disappears.
 */
export function withoutMissingMaterials(
  text: string,
  existing: ReadonlySet<string>,
): string {
  return text.replaceAll(REFERENCE, (whole, bang, label, material) => {
    if (existing.has(material as string)) return whole as string;
    return bang ? "" : (label as string);
  });
}
