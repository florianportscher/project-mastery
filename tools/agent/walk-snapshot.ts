const UUID =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const ISO_TIME =
  /\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?/g;
const CLOCK = /\b\d{1,2}:\d{2}(?::\d{2})?(?:\s?[AP]M)?\b/gi;
const AGO =
  /\b(?:\d+|a|an|about \d+)\s+(?:second|minute|hour|day|week|month|year)s?\s+ago\b/gi;
const MONTH_DAY =
  /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d{1,2}(?:, \d{4})?\b/g;

/**
 * Removes what differs between two walks of the same app: element refs, ids,
 * dates, times and the dev server's port.
 */
export function normalizeSnapshot(text: string) {
  return text
    .replace(/,? ?\bref=e\d+/g, "")
    .replace(/\[\s*\]/g, "")
    .replace(/localhost:\d+/g, "localhost:PORT")
    .replace(UUID, "<id>")
    .replace(ISO_TIME, "<date>")
    .replace(AGO, "<ago>")
    .replace(MONTH_DAY, "<date>")
    .replace(CLOCK, "<time>")
    .replace(/\[\s*,\s*/g, "[")
    .replace(/[ \t]+$/gm, "");
}
