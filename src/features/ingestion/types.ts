export const CHUNK_LABELS = [
  "content",
  "exercise",
  "solution",
  "admin",
] as const;

export type ChunkLabel = (typeof CHUNK_LABELS)[number];

/** The kinds of unit a page batch gives: a heading, or a chunk's kind. */
export const UNIT_LABELS = [...CHUNK_LABELS, "heading"] as const;

export type UnitLabel = (typeof UNIT_LABELS)[number];

/**
 * What the developer view shows without a cover, so that a developer who
 * studies the Course is not spoiled. Exercises are not among it because
 * nothing marks an old exam yet, and its tasks are read as exercises.
 */
export const OPEN_LABELS: ReadonlySet<string> = new Set<UnitLabel>([
  "content",
  "admin",
]);

export const HEADING_STYLES = ["title", "large", "bold"] as const;

/** Why a parse stored a page without reading it (`material_pages.skipped`). */
export type PageSkip =
  "blank" | "overlay" | "unreadable" | "uncovered" | "titles";

export type ParseStatus =
  "not_parsed" | "queued" | "parsing" | "parsed" | "failed";

export type ChunkView = {
  id: string;
  pageFrom: number;
  pageTo: number;
  label: ChunkLabel;
  markdown: string;
};

export type MaterialChunks = {
  courseId: string;
  name: string;
  parseStatus: ParseStatus;
  chunks: ChunkView[];
};
