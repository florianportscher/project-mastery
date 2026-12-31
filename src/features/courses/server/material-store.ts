import "server-only";
import { courseFolder } from "@/features/courses/domain/material-storage";
import { versionsBefore } from "@/features/courses/domain/material-versions";
import type {
  MaterialListItem,
  StoredMaterial,
} from "@/features/courses/types";
import type { ParseStatus } from "@/features/ingestion";
import { withLease } from "@/features/ingestion/server";
import { MATERIALS_BUCKET } from "@/lib/supabase/buckets";
import {
  INSUFFICIENT_PRIVILEGE,
  UNIQUE_VIOLATION,
} from "@/lib/supabase/error-codes";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase, Supabase } from "@/lib/supabase/types";

/**
 * Reads and writes Materials and their files as the signed-in Student, so
 * Row Level Security and the bucket policies apply: another Student's
 * Material reads as missing.
 */

/** A Material's stored file, or null when it is missing or not theirs. */
export async function findStoredFile(
  supabase: Supabase,
  path: string,
): Promise<{ size: number; contentType: string | undefined } | null> {
  const { data, error } = await supabase.storage
    .from(MATERIALS_BUCKET)
    .info(path);
  if (error) {
    if (error.message !== "Object not found") {
      console.error("Reading a Material's file failed", error);
    }
    return null;
  }
  return { size: data.size ?? 0, contentType: data.contentType ?? undefined };
}

/**
 * Removes Material files. True when they are gone, false when Storage
 * failed; missing files count as gone.
 */
export async function removeStoredFiles(
  supabase: Supabase,
  paths: string[],
): Promise<boolean> {
  if (paths.length === 0) return true;
  const { error } = await supabase.storage.from(MATERIALS_BUCKET).remove(paths);
  if (error) {
    console.error("Removing Material files failed", error);
    return false;
  }
  return true;
}

/** How many files `list` returns per page. */
const LIST_PAGE_SIZE = 1000;

/**
 * Removes every file in a folder and its sub-folders. True when they are
 * gone, false when Storage failed.
 */
async function removeFolder(
  supabase: Supabase,
  folder: string,
): Promise<boolean> {
  const bucket = supabase.storage.from(MATERIALS_BUCKET);
  for (;;) {
    // Each round lists from the start, since the last round removed its page.
    const { data, error } = await bucket.list(folder, {
      limit: LIST_PAGE_SIZE,
    });
    if (error) {
      console.error("Listing Material files failed", error);
      return false;
    }
    if (data.length === 0) return true;
    // A sub-folder is listed without an id, a file with one.
    for (const entry of data.filter((entry) => entry.id === null)) {
      if (!(await removeFolder(supabase, `${folder}/${entry.name}`))) {
        return false;
      }
    }
    const removed = await removeStoredFiles(
      supabase,
      data
        .filter((entry) => entry.id !== null)
        .map((file) => `${folder}/${file.name}`),
    );
    if (!removed) return false;
    if (data.length < LIST_PAGE_SIZE) return true;
  }
}

/**
 * Removes a Material's file and everything stored under its path: the page
 * images and figure crops of its parse. True when they are gone, false when
 * Storage failed.
 */
export async function removeMaterialFiles(
  supabase: Supabase,
  storagePath: string,
): Promise<boolean> {
  return (
    (await removeFolder(supabase, storagePath)) &&
    (await removeStoredFiles(supabase, [storagePath]))
  );
}

/**
 * Removes every file in a Course's folder, including files whose upload was
 * never registered as a Material and the page images and figure crops of
 * its Materials. True when they are gone, false when Storage failed.
 */
export async function removeCourseFiles(
  supabase: Supabase,
  owner: string,
  courseId: string,
): Promise<boolean> {
  return removeFolder(supabase, courseFolder(owner, courseId));
}

/**
 * Stores a Material owned by the signed-in Student. Returns "duplicate" when
 * a Material with this id already exists, "replaced" when the one it replaces
 * has a new version already, and "denied" when the Course is not theirs.
 */
export async function insertMaterial(
  supabase: Supabase,
  material: StoredMaterial & { replaces: string | null },
): Promise<"ok" | "duplicate" | "replaced" | "denied"> {
  const { error } = await supabase.from("materials").insert({
    replaces_id: material.replaces,
    id: material.id,
    course_id: material.courseId,
    name: material.name,
    media_type: material.mediaType,
    size_bytes: material.sizeBytes,
    storage_path: material.storagePath,
  });
  if (!error) return "ok";
  if (error.code === UNIQUE_VIOLATION) {
    return error.message.includes("replaces_id") ? "replaced" : "duplicate";
  }
  if (error.code === INSUFFICIENT_PRIVILEGE) return "denied";
  failed("Registering the Material", error);
}

/** The newest version of a Material: itself, or what replaces it by now. */
export async function newestVersion(
  supabase: Supabase,
  courseId: string,
  materialId: string,
): Promise<string> {
  const { data, error } = await supabase
    .from("materials")
    .select("id, replaces_id")
    .eq("course_id", courseId);
  if (error) failed("Loading the versions of a Material", error);
  let newest = materialId;
  for (;;) {
    const next = data.find(({ replaces_id }) => replaces_id === newest);
    if (!next) return newest;
    newest = next.id;
  }
}

/**
 * The Student's Materials among `materialIds`. Ids of missing Materials, or
 * of another Student's, are left out.
 */
export async function findMaterials(
  supabase: Supabase,
  materialIds: string[],
): Promise<StoredMaterial[]> {
  if (materialIds.length === 0) return [];
  const { data, error } = await supabase
    .from("materials")
    .select("id, course_id, name, media_type, size_bytes, storage_path")
    .in("id", materialIds);
  if (error) failed("Loading the Materials", error);
  return data.map((row) => ({
    id: row.id,
    courseId: row.course_id,
    name: row.name,
    mediaType: row.media_type,
    sizeBytes: row.size_bytes,
    storagePath: row.storage_path,
  }));
}

/**
 * Renames one of the Student's Materials and gives its Course's id. Null when
 * it is missing or not theirs.
 */
export async function updateMaterialName(
  supabase: Supabase,
  materialId: string,
  name: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("materials")
    .update({ name })
    .eq("id", materialId)
    .select("course_id")
    .maybeSingle();
  if (error) failed("Renaming the Material", error);
  return data?.course_id ?? null;
}

/**
 * Swaps one of the Student's Materials with its neighbour in Course order.
 * False when it is not theirs or is first (up) or last (down) already.
 */
export async function moveMaterialPosition(
  supabase: Supabase,
  materialId: string,
  direction: "up" | "down",
): Promise<boolean> {
  const { data, error } = await supabase.rpc("move_material", {
    p_material_id: materialId,
    p_direction: direction,
  });
  if (error) failed("Moving the Material", error);
  return data;
}

export async function removeMaterial(
  supabase: Supabase,
  materialId: string,
): Promise<void> {
  const { error } = await supabase
    .from("materials")
    .delete()
    .eq("id", materialId);
  if (error) failed("Deleting the Material", error);
}

/**
 * Deletes these Materials of one Student with their files. One whose files
 * can't be removed now stays.
 */
export async function deleteMaterialsOf(
  admin: AdminSupabase,
  owner: string,
  materialIds: string[],
): Promise<void> {
  if (materialIds.length === 0) return;
  const { data, error } = await admin
    .from("materials")
    .select("id, storage_path")
    .eq("owner", owner)
    .in("id", materialIds);
  if (error) failed("Loading the Materials to delete", error);
  for (const { id, storage_path } of data) {
    if (await removeMaterialFiles(admin, storage_path)) {
      await removeMaterial(admin, id);
    }
  }
}

/**
 * A link to one of the Student's Material files that works for
 * `expiresInSeconds`, or null when the file is missing or not theirs.
 */
export async function signFileUrl(
  supabase: Supabase,
  path: string,
  expiresInSeconds: number,
): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from(MATERIALS_BUCKET)
    .createSignedUrl(path, expiresInSeconds);
  if (error) {
    console.error("Signing a Material's link failed", error);
    return null;
  }
  return data.signedUrl;
}

/**
 * A Course's Materials in their order. One that a new version replaces is left
 * out: it is only kept until the topics have moved over.
 */
export async function listMaterials(
  supabase: Supabase,
  courseId: string,
): Promise<MaterialListItem[]> {
  const { data, error } = await supabase
    .from("materials")
    .select(
      "id, replaces_id, name, media_type, size_bytes, created_at, parse_status, pages_done, pages_total, parse_failure, parse_start_failed, heartbeat_at",
    )
    .eq("course_id", courseId)
    .order("position");
  if (error) failed("Loading the Materials", error);
  const unreadable = await supabase
    .from("material_pages")
    .select("material_id, page_number")
    .in(
      "material_id",
      data.map((row) => row.id),
    )
    .in("skipped", ["unreadable", "uncovered"])
    .order("page_number");
  if (unreadable.error)
    failed("Loading the unreadable pages", unreadable.error);
  const unreadablePages = (materialId: string) =>
    unreadable.data
      .filter((page) => page.material_id === materialId)
      .map((page) => page.page_number);
  const versions = data.map((row) => ({
    id: row.id,
    replaces: row.replaces_id,
  }));
  return data
    .filter((row) => !versions.some(({ replaces }) => replaces === row.id))
    .map((row) => ({
      id: row.id,
      name: row.name,
      mediaType: row.media_type,
      sizeBytes: row.size_bytes,
      createdAt: row.created_at,
      versionsBefore: versionsBefore(versions, row.id),
      parse: withLease(
        {
          status: row.parse_status as ParseStatus,
          pagesDone: row.pages_done,
          pagesTotal: row.pages_total,
          failure: row.parse_failure,
          startFailed: row.parse_start_failed,
          unreadablePages: unreadablePages(row.id),
        },
        row.heartbeat_at,
      ),
    }));
}
