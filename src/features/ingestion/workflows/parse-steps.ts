import "server-only";
import type { PageAnswer } from "@/features/ingestion/domain/language";
import {
  PAGES_PER_BATCH,
  type PageUnit,
} from "@/features/ingestion/domain/page-batches";
import { missingPages, overlayPages } from "@/features/ingestion/domain/pages";
import type { PagePicture } from "@/features/ingestion/domain/pictures";
import type { PageSkip } from "@/features/ingestion/types";
import { openMaterialPdf } from "@/features/ingestion/workflows/page-images";
import { recordEvent } from "@/features/tracking/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  FOREIGN_KEY_VIOLATION,
  UNIQUE_VIOLATION,
} from "@/lib/supabase/error-codes";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/**
 * The steps of a Material parse (`parse-material.ts`) that prepare and end
 * it, and what every step shares. Each step runs on the admin client, since
 * no Student is signed in, and so scopes every query to the Material and its
 * owner itself. Each starts with `loadMaterial`, which sets the Material's
 * heartbeat, and does nothing when it is gone. The page reads are in
 * `read-pages.ts`.
 */

export const PAGES_PER_STEP = 4 * PAGES_PER_BATCH;

export type ParseMaterialRow = {
  id: string;
  owner: string;
  course_id: string;
  name: string;
  media_type: string;
  storage_path: string;
};

/**
 * Loads the Material for a parse step and sets its heartbeat, so
 * `queue_material_parse` sees the parse alive. Null when it is gone.
 */
export async function loadMaterial(
  supabase: AdminSupabase,
  materialId: string,
): Promise<ParseMaterialRow | null> {
  const { data, error } = await supabase
    .from("materials")
    .update({ heartbeat_at: new Date().toISOString() })
    .eq("id", materialId)
    .select("id, owner, course_id, name, media_type, storage_path")
    .maybeSingle();
  if (error) failed("Loading the Material", error);
  return data;
}

export async function storedPageNumbers(
  supabase: AdminSupabase,
  materialId: string,
): Promise<number[]> {
  const { data, error } = await supabase
    .from("material_pages")
    .select("page_number")
    .eq("material_id", materialId);
  if (error) failed("Loading the page results", error);
  return data.map((page) => page.page_number);
}

/**
 * Whether the Material has chunks. They are written in one transaction
 * after every page is read, so existing ones are complete.
 */
export async function hasChunks(
  supabase: AdminSupabase,
  materialId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("chunks")
    .select("id")
    .eq("material_id", materialId)
    .limit(1);
  if (error) failed("Loading the chunks", error);
  return data.length > 0;
}

/**
 * One stored page: read, with the units that start on it, its pictures and
 * what its read answered about language and notation; or skipped.
 */
export type PageRow =
  | ({
      pageNumber: number;
      units: PageUnit[];
      pictures: PagePicture[];
    } & PageAnswer)
  | { pageNumber: number; skipped: PageSkip };

/**
 * Stores a page's result. False when the Material was deleted meanwhile;
 * a page stored already, by an earlier attempt, stays as it is.
 */
export async function storePage(
  supabase: AdminSupabase,
  material: ParseMaterialRow,
  page: PageRow,
): Promise<boolean> {
  const stored = await supabase.from("material_pages").insert({
    owner: material.owner,
    material_id: material.id,
    page_number: page.pageNumber,
    ...("skipped" in page
      ? { units: [], skipped: page.skipped }
      : {
          units: page.units,
          pictures: page.pictures,
          language: page.language,
          notes: page.notes,
        }),
  });
  if (stored.error?.code === FOREIGN_KEY_VIOLATION) return false;
  if (stored.error && stored.error.code !== UNIQUE_VIOLATION) {
    failed(`Storing page ${page.pageNumber}`, stored.error);
  }
  return true;
}

/**
 * Opens the Material, records its page count and stores its slide overlays
 * as skipped. The pages without a stored result are returned for reading, * in order.
 * Null when the Material is gone, also when it went meanwhile.
 */
export async function preparePages(
  materialId: string,
): Promise<number[] | null> {
  "use step";
  const supabase = createAdminClient();
  const material = await loadMaterial(supabase, materialId);
  if (!material) return null;
  // Out of `queued` at once, where Parse is offered when a start failed.
  const started = await supabase
    .from("materials")
    .update({ parse_status: "parsing", parse_failure: null })
    .eq("id", materialId);
  if (started.error) failed("Starting the parse", started.error);
  // A Retry reads the unreadable pages again, until chunks are stored.
  if (!(await hasChunks(supabase, materialId))) {
    const cleared = await supabase
      .from("material_pages")
      .delete()
      .eq("material_id", materialId)
      .eq("skipped", "unreadable");
    if (cleared.error) failed("Clearing the unreadable pages", cleared.error);
  }
  const stored = await storedPageNumbers(supabase, materialId);

  let pageCount = 1;
  let overlays: number[] = [];
  // An image is its own one page, without a text layer.
  if (material.media_type === "application/pdf") {
    const pdf = await openMaterialPdf(supabase, material.storage_path);
    pageCount = pdf.pageCount;
    overlays = overlayPages(await pdf.pageTexts());
  }
  for (const pageNumber of overlays) {
    if (stored.includes(pageNumber)) continue;
    const kept = await storePage(supabase, material, {
      pageNumber,
      skipped: "overlay",
    });
    if (!kept) return null;
    stored.push(pageNumber);
  }
  const missing = missingPages(pageCount, stored);

  const { data, error } = await supabase
    .from("materials")
    .update({
      pages_total: pageCount,
      pages_done: pageCount - missing.length,
    })
    .eq("id", materialId)
    .select("id");
  if (error) failed("Starting the parse", error);
  if (data.length === 0) return null;
  await recordParseEvent(supabase, material, "parse_started", {
    name: material.name,
    pages: pageCount,
    toRead: missing.length,
    overlays,
  });
  return missing;
}

/** Records how many pages have a result, and the Material's heartbeat. */
export async function recordProgress(
  supabase: AdminSupabase,
  materialId: string,
): Promise<void> {
  const done = await storedPageNumbers(supabase, materialId);
  const progress = await supabase
    .from("materials")
    .update({
      pages_done: done.length,
      heartbeat_at: new Date().toISOString(),
    })
    .eq("id", materialId);
  if (progress.error) failed("Recording the progress", progress.error);
}

export async function markParsed(materialId: string): Promise<void> {
  "use step";
  await endParse(materialId, "Finishing the parse", "parse_finished", {
    parse_status: "parsed",
    parse_failure: null,
    heartbeat_at: new Date().toISOString(),
  });
}

export async function failParse(
  materialId: string,
  reason: string,
): Promise<void> {
  "use step";
  await endParse(materialId, "Recording the failed parse", "parse_failed", {
    parse_status: "failed",
    parse_failure: reason,
  });
}

/** Stores how the parse ended, unless the Material is gone. */
async function endParse(
  materialId: string,
  action: string,
  type: "parse_finished" | "parse_failed",
  end: {
    parse_status: string;
    parse_failure: string | null;
    heartbeat_at?: string;
  },
): Promise<void> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("materials")
    .update(end)
    .eq("id", materialId)
    .select("id, owner, course_id")
    .maybeSingle();
  if (error) failed(action, error);
  if (!data) return;
  await recordParseEvent(
    supabase,
    data,
    type,
    end.parse_failure === null ? {} : { reason: end.parse_failure },
  );
}

function recordParseEvent(
  supabase: AdminSupabase,
  material: Pick<ParseMaterialRow, "id" | "owner" | "course_id">,
  type: "parse_started" | "parse_finished" | "parse_failed",
  data: NonNullable<Parameters<typeof recordEvent>[1]["data"]>,
): Promise<void> {
  return recordEvent(supabase, {
    type,
    studentId: material.owner,
    courseId: material.course_id,
    materialId: material.id,
    run: { kind: "parse", id: material.id },
    data,
  });
}
