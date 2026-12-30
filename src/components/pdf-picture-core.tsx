"use client";

import "client-only";
import { useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { useElementWidth } from "@/hooks/use-element-width";

// Must be set in the module that renders <Document>, see the react-pdf README.
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

/** A part of a page in thousandths of its width and height, 0,0 top-left. */
export type PageBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/** Around a box, in thousandths of the page: the boxes found cut labels off. */
const MARGIN = 30;
const PAGE_SIZE = 1000;
// A4 until the page says otherwise.
const DEFAULT_ASPECT = 1.414;

/**
 * The part of one PDF page inside `box`, with a margin, drawn by PDF.js; the
 * whole page without a box. Import `PdfPicture` instead, which loads this
 * only in the browser.
 */
export function PdfPictureCore({
  file,
  page,
  box,
  label,
}: {
  file: string;
  /** The 1-based page. */
  page: number;
  box: PageBox | null;
  /** What the picture shows, for screen readers. */
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const width = useElementWidth(ref);
  const [aspect, setAspect] = useState(DEFAULT_ASPECT);
  const part = box
    ? {
        left: Math.max(0, box.left - MARGIN),
        top: Math.max(0, box.top - MARGIN),
        right: Math.min(PAGE_SIZE, box.right + MARGIN),
        bottom: Math.min(PAGE_SIZE, box.bottom + MARGIN),
      }
    : { left: 0, top: 0, right: PAGE_SIZE, bottom: PAGE_SIZE };
  const share = {
    width: (part.right - part.left) / PAGE_SIZE,
    height: (part.bottom - part.top) / PAGE_SIZE,
  };
  // The page's width so that the part fills the container's width.
  const pageWidth = width ? Math.round(width / share.width) : undefined;
  const pageHeight = pageWidth ? pageWidth * aspect : 0;

  return (
    <div
      ref={ref}
      role="img"
      aria-label={label}
      className="relative max-w-full overflow-hidden rounded-md border bg-white"
      style={{ height: pageHeight ? pageHeight * share.height : undefined }}
    >
      {pageWidth && (
        <div
          className="absolute"
          style={{
            left: -(part.left / PAGE_SIZE) * pageWidth,
            top: -(part.top / PAGE_SIZE) * pageHeight,
          }}
        >
          <Document file={file} loading={null} error={null}>
            <Page
              pageNumber={page}
              width={pageWidth}
              renderTextLayer={false}
              renderAnnotationLayer={false}
              loading={null}
              onLoadSuccess={({ originalWidth, originalHeight }) =>
                setAspect(originalHeight / originalWidth)
              }
            />
          </Document>
        </div>
      )}
    </div>
  );
}
