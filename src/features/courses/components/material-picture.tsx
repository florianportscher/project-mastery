"use client";

import Image from "next/image";
import { PdfPicture, type PageBox } from "@/components/pdf-picture";
import { Skeleton } from "@/components/ui/skeleton";
import { useOpenedMaterial } from "@/features/courses/hooks/use-opened-material";

/**
 * Pictures cut out of one page of a Material, to stand in a text; the whole
 * page when none was found on it. A Material that is an image is shown whole.
 */
export function MaterialPicture({
  materialId,
  page,
  pictures,
  label,
}: {
  materialId: string;
  /** The 1-based page. */
  page: number;
  pictures: Array<{ description: string; box: PageBox }>;
  /** What to call it when no picture describes itself. */
  label: string;
}) {
  const opened = useOpenedMaterial(materialId, { asPicture: true });
  if (opened.status === "loading") {
    return <Skeleton className="aspect-[4/3] w-full" />;
  }
  if (opened.status === "failed") {
    return <p className="text-sm text-muted-foreground">{opened.message}</p>;
  }
  if (opened.mediaType !== "application/pdf") {
    return (
      <div className="relative h-80 w-full">
        {/* A signed Storage link: served as is, not optimized. */}
        <Image
          src={opened.url}
          alt={label}
          fill
          unoptimized
          sizes="(min-width: 640px) 40rem, 100vw"
          className="object-contain"
        />
      </div>
    );
  }
  const shown =
    pictures.length > 0 ? pictures : [{ description: label, box: null }];
  return (
    <div className="flex flex-col gap-3">
      {shown.map(({ description, box }, index) => (
        <PdfPicture
          key={index}
          file={opened.url}
          page={page}
          box={box}
          label={description}
        />
      ))}
    </div>
  );
}
