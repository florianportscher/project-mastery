"use client";

import Image from "next/image";
import { PdfViewer } from "@/components/pdf-viewer";
import { Skeleton } from "@/components/ui/skeleton";
import { useOpenedMaterial } from "@/features/courses/hooks/use-opened-material";

/**
 * A Material's file: a PDF in the PDF viewer, at `page` when given, or an
 * image as an image. It loads from a short-lived link the server signs on
 * mounting, so key it by the Material to load another. Its parent needs a
 * definite height, which the file fills.
 */
export function MaterialFile({
  materialId,
  name,
  page,
  onPageChange,
  marked,
  defaultZoom,
  onZoomChange,
}: {
  materialId: string;
  /** The Material's name, the image's alternative text. */
  name: string;
  /** The 1-based PDF page to show first. */
  page?: number;
  onPageChange?: (page: number) => void;
  /** PDF pages to mark as cited. */
  marked?: { from: number; to: number };
  defaultZoom?: number;
  onZoomChange?: (zoom: number) => void;
}) {
  const opened = useOpenedMaterial(materialId);

  if (opened.status === "loading") {
    return <Skeleton className="aspect-[1/1.414] w-full" />;
  }
  if (opened.status === "failed") {
    return (
      <p role="alert" className="text-sm text-destructive">
        {opened.message}
      </p>
    );
  }
  return opened.mediaType === "application/pdf" ? (
    <PdfViewer
      file={opened.url}
      defaultPage={page}
      onPageChange={onPageChange}
      marked={marked}
      defaultZoom={defaultZoom}
      onZoomChange={onZoomChange}
      className="h-full"
    />
  ) : (
    <div className="relative h-full w-full">
      {/* A signed Storage link: served as is, not optimized. */}
      <Image
        src={opened.url}
        alt={name}
        fill
        unoptimized
        sizes="(min-width: 640px) 48rem, 100vw"
        className="object-contain"
      />
    </div>
  );
}
