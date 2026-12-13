import type { ParseState } from "@/features/ingestion";

export type CourseListItem = {
  id: string;
  name: string;
};

export type MaterialListItem = {
  id: string;
  name: string;
  mediaType: string;
  sizeBytes: number;
  /** When it was uploaded, as an ISO timestamp. */
  createdAt: string;
  parse: ParseState;
};

export type StoredMaterial = {
  id: string;
  courseId: string;
  name: string;
  mediaType: string;
  sizeBytes: number;
  storagePath: string;
};

/** A Course in the Course list, with what deleting it takes along. */
export type CourseWithCounts = CourseListItem & {
  materialCount: number;
  /** The Brief's exam date, `YYYY-MM-DD`, or null when it has none. */
  examDate: string | null;
};

/** What the source pane opens: a Material at some pages. */
export type SourceRequest = {
  materialId: string;
  pageFrom: number;
  pageTo: number;
};

export type MaterialSource = {
  materialId: string;
  materialName: string;
  /** The page it opens at. */
  pageFrom: number;
  pageTo: number;
  /** Whether the pages are not in the Material: it opens at p. 1. */
  pageNotFound?: boolean;
};
