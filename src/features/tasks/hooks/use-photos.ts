"use client";

import { useRef, useState } from "react";
import { fitPhoto, MOST_PHOTOS } from "@/features/tasks/domain/photo-size";
import { MATERIALS_BUCKET } from "@/lib/supabase/buckets";
import { removeUploadedFile, uploadFile } from "@/lib/supabase/upload";

export type PhotoItem = {
  /** Where it is stored; null while it uploads. */
  path: string | null;
  /** A local preview. */
  preview: string;
  failed: boolean;
};

/** The photo as a JPEG of at most 2,000 px on its longest side. */
async function scale(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  const { width, height } = fitPhoto(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.85),
  );
  if (!blob) throw new Error("The photo could not be scaled.");
  return new File([blob], "photo.jpg", { type: "image/jpeg" });
}

/**
 * Up to four photos of an answer: each is scaled in the browser and
 * uploaded to the Student's folder of the Course, where today's policies
 * and the deletion of the Course cover it.
 */
export function usePhotos(ownerId: string, courseId: string) {
  const [items, setItems] = useState<PhotoItem[]>([]);
  const count = useRef(0);

  const add = async (files: FileList | File[]) => {
    for (const file of [...files]) {
      if (count.current >= MOST_PHOTOS) break;
      count.current += 1;
      const preview = URL.createObjectURL(file);
      setItems((all) => [...all, { path: null, preview, failed: false }]);
      let path: string | null = null;
      try {
        const scaled = await scale(file);
        const target = `${ownerId}/${courseId}/answers/${crypto.randomUUID()}.jpg`;
        const outcome = await uploadFile({
          bucket: MATERIALS_BUCKET,
          path: target,
          file: scaled,
        });
        if (outcome === "uploaded") path = target;
        else void removeUploadedFile(MATERIALS_BUCKET, target);
      } catch {
        path = null;
      }
      setItems((all) =>
        all.map((item) =>
          item.preview === preview
            ? { ...item, path, failed: path === null }
            : item,
        ),
      );
    }
  };

  const remove = (preview: string) => {
    count.current -= 1;
    setItems((all) => {
      const gone = all.find((item) => item.preview === preview);
      if (gone?.path) void removeUploadedFile(MATERIALS_BUCKET, gone.path);
      return all.filter((item) => item.preview !== preview);
    });
  };

  const clear = () => {
    count.current = 0;
    setItems([]);
  };

  return {
    items,
    add,
    remove,
    clear,
    paths: items.flatMap((item) => (item.path ? [item.path] : [])),
    uploading: items.some((item) => item.path === null && !item.failed),
    full: items.length >= MOST_PHOTOS,
  };
}
