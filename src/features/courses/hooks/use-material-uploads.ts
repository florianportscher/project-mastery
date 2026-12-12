"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { materialNameFromFilename } from "@/features/courses/domain/material-name";
import { materialStoragePath } from "@/features/courses/domain/material-storage";
import {
  materialFileSchema,
  type MaterialReference,
} from "@/features/courses/schemas";
import { registerMaterial } from "@/features/courses/server/actions";
import { MATERIALS_BUCKET } from "@/lib/supabase/buckets";
import { removeUploadedFile, uploadFile } from "@/lib/supabase/upload";

export type MaterialUpload = {
  key: string;
  filename: string;
  mediaType: string;
  status: "uploading" | "registering" | "failed";
  /** Share of the bytes sent, from 0 to 1. */
  progress: number;
  materialId?: string;
  message?: string;
  /** Whether trying again can help: false for a refused file. */
  canRetry: boolean;
};

const uploadFailed = "The upload failed. Please try again.";

/**
 * Uploads files as Materials of a Course: each file is checked, uploaded
 * straight to Storage with progress under a new Material id, then
 * registered. A finished upload leaves the list, since the Materials list
 * shows it; a failed one stays with its message until retried or dismissed.
 * A retry keeps the Material id: it registers again a file already in Storage,
 * and uploads again one that did not arrive, so the Course holds one Material.
 */
export function useMaterialUploads({
  ownerId,
  courseId,
  onRegistered,
  refresh = "after-register",
  listedIds,
}: {
  /**
   * The ids of the Materials the page lists. When given, a registered upload
   * stays in the list until its Material is listed, so the Student never sees
   * a gap between the two.
   */
  listedIds?: ReadonlySet<string>;
  ownerId: string;
  courseId: string;
  onRegistered?: (material: MaterialReference) => void;
  /**
   * When the router refreshes, so pages show the new Material. "on-leave"
   * where a refresh would replace what the Student is writing: the refresh
   * then waits until the page unmounts.
   */
  refresh?: "after-register" | "on-leave";
}) {
  const router = useRouter();
  const [uploads, setUploads] = useState<MaterialUpload[]>([]);
  const registeredCallback = useRef(onRegistered);
  useEffect(() => {
    registeredCallback.current = onRegistered;
  });
  const waitForListing = listedIds !== undefined;
  const files = useRef(new Map<string, File>());
  const controllers = useRef(new Map<string, AbortController>());
  // The Material id of each upload, and whether its file reached Storage.
  const stored = useRef(
    new Map<string, { materialId: string; uploaded: boolean }>(),
  );

  const update = useCallback(
    (key: string, change: Partial<MaterialUpload>) =>
      setUploads((current) =>
        current.map((upload) =>
          upload.key === key ? { ...upload, ...change } : upload,
        ),
      ),
    [],
  );

  const forget = useCallback((key: string) => {
    files.current.delete(key);
    stored.current.delete(key);
    controllers.current.get(key)?.abort();
    controllers.current.delete(key);
    setUploads((current) => current.filter((upload) => upload.key !== key));
  }, []);

  // A registered upload leaves once the page lists its Material.
  // Adjusted while rendering, so no frame shows both rows or neither.
  const isListed = (upload: MaterialUpload) =>
    upload.materialId !== undefined && listedIds?.has(upload.materialId);
  if (uploads.some(isListed)) {
    setUploads(uploads.filter((upload) => !isListed(upload)));
  }

  // Leaving the page cancels unfinished uploads. With refresh "on-leave",
  // leaving after a registration refreshes the router, which drops its cached
  // pages: Back then shows the new Material, on the Materials page and in the
  // Chat.
  const refreshOnLeave = useRef(false);
  useEffect(() => {
    const running = controllers.current;
    return () => {
      for (const controller of running.values()) controller.abort();
      if (refreshOnLeave.current) router.refresh();
    };
  }, [router]);

  const run = useCallback(
    async (key: string, file: File) => {
      const check = materialFileSchema.safeParse({
        mediaType: file.type,
        sizeBytes: file.size,
      });
      if (!check.success) {
        update(key, {
          status: "failed",
          message: check.error.issues[0]?.message,
          canRetry: false,
        });
        return;
      }

      const name = materialNameFromFilename(file.name);
      const attempt = stored.current.get(key) ?? {
        materialId: crypto.randomUUID(),
        uploaded: false,
      };
      stored.current.set(key, attempt);
      const { materialId } = attempt;
      const path = materialStoragePath(ownerId, courseId, materialId);
      const controller = new AbortController();
      controllers.current.set(key, controller);
      update(key, {
        status: "uploading",
        progress: 0,
        message: undefined,
        canRetry: true,
      });

      // A retry after a lost registration answer finds the file in Storage.
      if (!attempt.uploaded) {
        const outcome = await uploadFile({
          bucket: MATERIALS_BUCKET,
          path,
          file,
          signal: controller.signal,
          onProgress: (progress) => update(key, { progress }),
        });
        if (outcome !== "uploaded") {
          // Storage may have stored the file before the response was lost or
          // the Student cancelled, so remove it; a missing file is harmless.
          await removeUploadedFile(MATERIALS_BUCKET, path);
          if (outcome === "cancelled") return;
          controllers.current.delete(key);
          update(key, { status: "failed", message: uploadFailed });
          return;
        }
        attempt.uploaded = true;
      }

      update(key, { status: "registering", progress: 1 });
      let result: Awaited<ReturnType<typeof registerMaterial>>;
      let thrown = false;
      try {
        result = await registerMaterial({
          materialId,
          courseId,
          name,
          mediaType: file.type,
          sizeBytes: file.size,
        });
      } catch (error) {
        // The Material may be stored and only the answer lost, so the file
        // stays. Deleting the Course removes a file left without a Material.
        console.error("Registering a Material failed", error);
        thrown = true;
        result = { ok: false, message: uploadFailed };
      }
      controllers.current.delete(key);
      if (result.ok) {
        if (refresh === "on-leave") refreshOnLeave.current = true;
        else router.refresh();
        registeredCallback.current?.({
          materialId,
          name,
          mediaType: file.type as MaterialReference["mediaType"],
        });
        if (waitForListing) update(key, { materialId });
        else forget(key);
        return;
      }
      // A refusal the server answered removed the file from Storage, so the
      // retry uploads it again; a lost answer (thrown above) leaves it there.
      if (!thrown) attempt.uploaded = false;
      const fieldError = Object.values(result.fieldErrors ?? {})[0]?.[0];
      update(key, { status: "failed", message: fieldError ?? result.message });
    },
    [courseId, ownerId, refresh, router, update, forget, waitForListing],
  );

  const add = useCallback(
    (picked: Iterable<File>) => {
      const added = [...picked].map((file) => {
        const key = crypto.randomUUID();
        files.current.set(key, file);
        return { key, file };
      });
      setUploads((current) => [
        ...current,
        ...added.map(({ key, file }) => ({
          key,
          filename: file.name,
          mediaType: file.type,
          status: "uploading" as const,
          progress: 0,
          canRetry: true,
        })),
      ]);
      for (const { key, file } of added) void run(key, file);
    },
    [run],
  );

  const retry = useCallback(
    (key: string) => {
      const file = files.current.get(key);
      // One run at a time: a running upload keeps its controller.
      if (file && !controllers.current.has(key)) void run(key, file);
    },
    [run],
  );

  return {
    uploads,
    add,
    retry,
    remove: forget,
  };
}
