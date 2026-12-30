"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

export type { PageBox } from "./pdf-picture-core";

/**
 * A part of one PDF page, such as a picture of a Material. PDF.js needs
 * browser APIs, so it is loaded on the client only.
 */
export const PdfPicture = dynamic(
  () => import("./pdf-picture-core").then((module) => module.PdfPictureCore),
  {
    ssr: false,
    loading: () => <Skeleton className="aspect-[4/3] w-full" />,
  },
);
