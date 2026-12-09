/**
 * What code decides about a Material's pages: which it skips without a page
 * call (slide overlays from the PDF's text layer, blank renders from their
 * pixels), and which a retried parse still reads.
 */

/**
 * The page numbers, 1-based and in order, of a Material with `pageCount`
 * pages that have no stored page result yet: the pages a retried parse still
 * renders and reads.
 */
export function missingPages(
  pageCount: number,
  storedPageNumbers: readonly number[],
): number[] {
  const stored = new Set(storedPageNumbers);
  const missing: number[] = [];
  for (let page = 1; page <= pageCount; page++) {
    if (!stored.has(page)) missing.push(page);
  }
  return missing;
}

/**
 * `overlay` and `blank` pages had no model call, so they count neither as a
 * read nor as a failure.
 */
export function noPageRead(skips: readonly (string | null)[]): boolean {
  const answered = skips.some(
    (skip) => skip === null || skip === "titles" || skip === "uncovered",
  );
  return skips.includes("unreadable") && !answered;
}

/** A page's text without any whitespace, so line breaks never matter. */
function collapse(text: string): string {
  return text.replaceAll(/\s+/g, "");
}

/**
 * The 1-based numbers of the pages that are slide overlays: a page whose
 * collapsed text is non-empty and is the start of a longer text on
 * the next page, so that page shows everything it does and more. Equal text
 * layers, such as a stamp on each scan, are each read.
 */
export function overlayPages(texts: readonly string[]): number[] {
  const collapsed = texts.map(collapse);
  return collapsed.flatMap((text, index) => {
    const next = collapsed[index + 1];
    return text !== "" &&
      next !== undefined &&
      next.length > text.length &&
      next.startsWith(text)
      ? [index + 1]
      : [];
  });
}

/**
 * A value with the NUL characters taken out of every string in it. Postgres
 * refuses a NUL in text and jsonb, and a text layer with an odd font encoding
 * carries them, as may the answer that copied it.
 */
export function withoutNul<T>(value: T): T {
  if (typeof value === "string") return value.replaceAll("\0", "") as T;
  if (Array.isArray(value)) return value.map(withoutNul) as T;
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, withoutNul(item)]),
    ) as T;
  }
  return value;
}

/** A channel value below this is ink, not paper. */
const INK_BELOW = 200;

/**
 * The share of ink pixels under which a render counts as blank: 0.05% of a
 * 2,000 × 1,414 render is about 1,400 pixels, enough for a page number or a
 * scanner speck but not for a line of text.
 */
const BLANK_INK_SHARE = 0.0005;

/**
 * Whether a render is almost all white, from its RGBA pixels: a page call
 * would find nothing to transcribe on it.
 */
export function isBlankRender(rgba: Uint8ClampedArray): boolean {
  const pixels = rgba.length / 4;
  const limit = pixels * BLANK_INK_SHARE;
  let ink = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (
      Math.min(rgba[i] ?? 255, rgba[i + 1] ?? 255, rgba[i + 2] ?? 255) <
      INK_BELOW
    ) {
      ink += 1;
      if (ink > limit) return false;
    }
  }
  return true;
}
