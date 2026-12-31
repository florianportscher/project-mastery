"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { materialStoragePath } from "@/features/courses/domain/material-storage";
import {
  courseIdSchema,
  courseNotFoundMessage,
  createCourseSchema,
  materialIdSchema,
  openMaterialSchema,
  moveMaterialSchema,
  registerMaterialSchema,
  renameCourseSchema,
  renameMaterialSchema,
  uploadIdsSchema,
} from "@/features/courses/schemas";
import {
  findCourse,
  insertCourse,
  removeCourse,
  updateCourseName,
} from "@/features/courses/server/course-store";
import {
  findMaterials,
  findStoredFile,
  insertMaterial,
  newestVersion,
  moveMaterialPosition,
  removeCourseFiles,
  removeMaterial,
  removeMaterialFiles,
  removeStoredFiles,
  signFileUrl,
  updateMaterialName,
} from "@/features/courses/server/material-store";
import { startParse } from "@/features/ingestion/server";
import { recordEvent } from "@/features/tracking/server";
import { getUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";
import {
  parseActionInput,
  signedOut,
  type ActionResult,
} from "@/lib/validation/action";

const courseNotFound = { ok: false, message: courseNotFoundMessage } as const;
const uploadIncomplete = {
  ok: false,
  message: "The upload did not finish. Please try again.",
} as const;

export async function createCourse(input: {
  name: string;
}): Promise<ActionResult<{ id: string }>> {
  const parsed = parseActionInput(createCourseSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;

  const supabase = await createClient();
  const id = await insertCourse(supabase, parsed.data.name);
  await recordEvent(supabase, { type: "course_created", courseId: id });
  revalidatePath("/", "layout");
  return { ok: true, data: { id } };
}

export async function renameCourse(input: {
  courseId: string;
  name: string;
}): Promise<ActionResult> {
  const parsed = parseActionInput(renameCourseSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;

  const supabase = await createClient();
  const { courseId, name } = parsed.data;
  if (!(await updateCourseName(supabase, courseId, name))) {
    return courseNotFound;
  }
  await recordEvent(supabase, {
    type: "course_renamed",
    courseId,
    data: { name },
  });

  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

/**
 * Registers a file the browser uploaded to Storage as a Material of the
 * Course. The upload went to `<owner>/<course>/<material id>` first, because
 * Server Action bodies are too small for the file. When it refuses the
 * upload, it removes the file again, so no file stays behind without a
 * Material. It does not revalidate pages: the client refreshes the router
 * when it suits the page, because revalidating would replace a page the
 * Student is typing in.
 */
export async function registerMaterial(input: {
  materialId: string;
  courseId: string;
  name: string;
  mediaType: string;
  sizeBytes: number;
  /** The Material of which it is a new version. */
  replaces?: string;
}): Promise<ActionResult<{ id: string }>> {
  const user = await getUser();
  if (!user) return signedOut;
  const supabase = await createClient();

  const parsed = parseActionInput(registerMaterialSchema, input);
  if (!parsed.ok) {
    // The ids alone locate the upload, so it is removed even when the name,
    // type or size is refused.
    const upload = uploadIdsSchema.safeParse(input);
    if (upload.success) {
      const { courseId, materialId } = upload.data;
      await removeStoredFiles(supabase, [
        materialStoragePath(user.id, courseId, materialId),
      ]);
    }
    return parsed;
  }
  const material = parsed.data;
  const path = materialStoragePath(
    user.id,
    material.courseId,
    material.materialId,
  );
  const removeUpload = () => removeStoredFiles(supabase, [path]);

  if (!(await findCourse(supabase, material.courseId))) {
    await removeUpload();
    return courseNotFound;
  }

  const stored = await findStoredFile(supabase, path);
  if (
    !stored ||
    stored.size !== material.sizeBytes ||
    stored.contentType !== material.mediaType
  ) {
    await removeUpload();
    return uploadIncomplete;
  }

  // One that was deleted meanwhile has nothing left to replace.
  const [replaced] = await findMaterials(
    supabase,
    material.replaces ? [material.replaces] : [],
  );
  let replaces: string | null;
  let inserted: Awaited<ReturnType<typeof insertMaterial>>;
  do {
    // Of two new versions of one file, the later one replaces the first.
    replaces =
      replaced?.courseId === material.courseId
        ? await newestVersion(supabase, material.courseId, replaced.id)
        : null;
    // A second registration of the same upload.
    if (replaces === material.materialId) {
      return { ok: true, data: { id: material.materialId } };
    }
    inserted = await insertMaterial(supabase, {
      id: material.materialId,
      courseId: material.courseId,
      name: material.name,
      mediaType: material.mediaType,
      sizeBytes: material.sizeBytes,
      storagePath: path,
      replaces,
    });
  } while (inserted === "replaced");
  // A second registration of the same upload keeps the first one's file.
  if (inserted === "duplicate")
    return { ok: true, data: { id: material.materialId } };
  if (inserted === "denied") {
    await removeUpload();
    return courseNotFound;
  }

  await recordEvent(supabase, {
    type: "material_uploaded",
    courseId: material.courseId,
    materialId: material.materialId,
    data: {
      name: material.name,
      mediaType: material.mediaType,
      sizeBytes: material.sizeBytes,
      ...(replaces && { replaces }),
    },
  });
  // A new Material starts `queued` (the column default); its parse runs in
  // the background.
  await startParse(supabase, material.materialId);
  return { ok: true, data: { id: material.materialId } };
}

const materialNotFound = {
  ok: false,
  message: "This material does not exist.",
} as const;

export async function renameMaterial(input: {
  materialId: string;
  name: string;
}): Promise<ActionResult> {
  const parsed = parseActionInput(renameMaterialSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;

  const supabase = await createClient();
  const { materialId, name } = parsed.data;
  const courseId = await updateMaterialName(supabase, materialId, name);
  if (!courseId) return materialNotFound;
  await recordEvent(supabase, {
    type: "material_renamed",
    courseId,
    materialId,
    data: { name },
  });

  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

/**
 * Moves one of the Student's Materials one place up or down in Course
 * order.
 */
export async function moveMaterial(input: {
  materialId: string;
  direction: "up" | "down";
}): Promise<ActionResult> {
  const parsed = parseActionInput(moveMaterialSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;

  const supabase = await createClient();
  const { materialId, direction } = parsed.data;
  if (!(await moveMaterialPosition(supabase, materialId, direction))) {
    return materialNotFound;
  }
  const [material] = await findMaterials(supabase, [materialId]);
  await recordEvent(supabase, {
    type: "material_moved",
    courseId: material?.courseId,
    materialId,
    data: { direction },
  });

  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

/**
 * Deletes one of the Student's Materials for good: its file, page images and
 * figure crops (stored by parses before #62) first, then the Material, so no
 * file stays behind without one. A parse that is still running stops at its
 * next step.
 */
export async function deleteMaterial(input: {
  materialId: string;
}): Promise<ActionResult> {
  const parsed = parseActionInput(materialIdSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const supabase = await createClient();

  const [material] = await findMaterials(supabase, [parsed.data.materialId]);
  if (!material) return materialNotFound;
  if (!(await removeMaterialFiles(supabase, material.storagePath))) {
    return {
      ok: false,
      message: "The material could not be deleted. Please try again.",
    };
  }
  await removeMaterial(supabase, parsed.data.materialId);
  // Without the Material, whose events went with it.
  await recordEvent(supabase, {
    type: "material_deleted",
    courseId: material.courseId,
    data: { materialId: material.id },
  });

  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

/** How long a link to open a Material works, in seconds. */
const MATERIAL_LINK_SECONDS = 5 * 60;

/**
 * A short-lived link to one of the Student's Materials, to show it in the
 * viewer, with its name and type. With `asPicture` a part of it is shown in
 * a text, which is not recorded as opening it.
 */
export async function openMaterial(input: {
  materialId: string;
  asPicture?: boolean;
}): Promise<ActionResult<{ name: string; mediaType: string; url: string }>> {
  const parsed = parseActionInput(openMaterialSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const supabase = await createClient();

  const [material] = await findMaterials(supabase, [parsed.data.materialId]);
  if (!material) return materialNotFound;
  const url = await signFileUrl(
    supabase,
    material.storagePath,
    MATERIAL_LINK_SECONDS,
  );
  if (!url) {
    return {
      ok: false,
      message: "The material could not be opened. Please try again.",
    };
  }
  if (!parsed.data.asPicture) {
    await recordEvent(supabase, {
      type: "material_opened",
      courseId: material.courseId,
      materialId: material.id,
    });
  }
  return {
    ok: true,
    data: { name: material.name, mediaType: material.mediaType, url },
  };
}

/**
 * Deletes one of the Student's Courses for good, with its Materials. The files go first: when Storage fails, the
 * Course stays, so it never disappears while its files stay behind.
 */
export async function deleteCourse(input: {
  courseId: string;
}): Promise<ActionResult> {
  const parsed = parseActionInput(courseIdSchema, input);
  if (!parsed.ok) return parsed;
  const user = await getUser();
  if (!user) return signedOut;
  const supabase = await createClient();
  const { courseId } = parsed.data;

  if (!(await findCourse(supabase, courseId))) return courseNotFound;
  if (!(await removeCourseFiles(supabase, user.id, courseId))) {
    return {
      ok: false,
      message:
        "The course's materials could not be deleted, so the course was kept. Please try again.",
    };
  }
  const deleted = await removeCourse(supabase, courseId);
  if (!deleted) return courseNotFound;
  // Without the Course, whose events went with it.
  await recordEvent(supabase, { type: "course_deleted", data: { courseId } });

  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}
