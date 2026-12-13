"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { PdfPicture } from "@/components/pdf-picture";
import { Skeleton } from "@/components/ui/skeleton";
import { openMaterial } from "@/features/courses/server/actions";

type Opened = { url: string; mediaType: string } | "loading" | "failed";

// One link per Material while the page is open, so its pictures share it.
const links = new Map<string, ReturnType<typeof openMaterial>>();

function linkTo(materialId: string) {
  const known = links.get(materialId);
  if (known) return known;
  const opened = openMaterial({ materialId });
  links.set(materialId, opened);
  // A failed link is asked for again next time.
  void opened.then((result) => result.ok || links.delete(materialId));
  return opened;
}

/**
 * A picture of a Material: the part of its page inside `box`, or the whole
 * page without one, drawn from the Material's own file.
 */
export function MaterialPicture({
  materialId,
  page,
  box,
  description,
}: {
  materialId: string;
  page: number;
  box: { left: number; top: number; right: number; bottom: number } | null;
  description: string;
}) {
  const [opened, setOpened] = useState<Opened>("loading");

  useEffect(() => {
    let current = true;
    void linkTo(materialId).then(
      (result) => {
        if (current)
          setOpened(
            result.ok
              ? { url: result.data.url, mediaType: result.data.mediaType }
              : "failed",
          );
      },
      () => current && setOpened("failed"),
    );
    return () => {
      current = false;
    };
  }, [materialId]);

  if (opened === "loading") return <Skeleton className="aspect-[4/3] w-full" />;
  if (opened === "failed")
    return <p className="text-sm text-muted-foreground">{description}</p>;
  return opened.mediaType === "application/pdf" ? (
    <PdfPicture file={opened.url} page={page} box={box} label={description} />
  ) : (
    <div className="relative h-[40dvh] w-full">
      <Image
        src={opened.url}
        alt={description}
        fill
        unoptimized
        sizes="48rem"
        className="object-contain"
      />
    </div>
  );
}
