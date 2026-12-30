"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { materialNameFromFilename } from "@/features/courses/domain/material-name";
import { materialStoragePath } from "@/features/courses/domain/material-storage";
import { materialFileSchema } from "@/features/courses/schemas";
import { registerMaterial } from "@/features/courses/server/actions";
import { MATERIALS_BUCKET } from "@/lib/supabase/buckets";
import { removeUploadedFile, uploadFile } from "@/lib/supabase/upload";

/** A file to upload, and the Material of which it is a new version. */
export type PickedFile = {
  file: File;
  replaces?: { id: string; name: string };
};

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
  listedIds,
  onReading,
}: {
  /**
   * The ids of the Materials the page lists. A registered upload stays in the
   * list until its Material is listed, so the Student never sees a gap between
   * the two.
   */
  listedIds: ReadonlySet<string>;
  ownerId: string;
  courseId: string;
  /** Called with a Material that was registered and is read from now on. */
  onReading?: (materialId: string) => Promise<unknown>;
}) {
  const router = useRouter();
  const [uploads, setUploads] = useState<MaterialUpload[]>([]);
  const files = useRef(new Map<string, PickedFile>());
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
    upload.materialId !== undefined && listedIds.has(upload.materialId);
  if (uploads.some(isListed)) {
    setUploads(uploads.filter((upload) => !isListed(upload)));
  }

  // Leaving the page cancels unfinished uploads.
  useEffect(() => {
    const running = controllers.current;
    return () => {
      for (const controller of running.values()) controller.abort();
    };
  }, []);

  const run = useCallback(
    async (key: string, { file, replaces }: PickedFile) => {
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

      const name = replaces?.name ?? materialNameFromFilename(file.name);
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
          replaces: replaces?.id,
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
        router.refresh();
        update(key, { materialId });
        void onReading?.(materialId).catch(console.error);
        return;
      }
      // A refusal the server answered removed the file from Storage, so the
      // retry uploads it again; a lost answer (thrown above) leaves it there.
      if (!thrown) attempt.uploaded = false;
      const fieldError = Object.values(result.fieldErrors ?? {})[0]?.[0];
      update(key, { status: "failed", message: fieldError ?? result.message });
    },
    [courseId, onReading, ownerId, router, update],
  );

  const add = useCallback(
    (picked: readonly PickedFile[]) => {
      const added = picked.map((each) => {
        const key = crypto.randomUUID();
        files.current.set(key, each);
        return { key, ...each };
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
      for (const { key, ...each } of added) void run(key, each);
    },
    [run],
  );

  const retry = useCallback(
    (key: string) => {
      const picked = files.current.get(key);
      // One run at a time: a running upload keeps its controller.
      if (picked && !controllers.current.has(key)) void run(key, picked);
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
