import "server-only";
import path from "node:path";
import { definePDFJSModule, getDocumentProxy } from "unpdf";
import { isBlankRender } from "@/features/ingestion/domain/pages";
import {
  fileUnreadableReason,
  parseFailureError,
} from "@/features/ingestion/domain/parse-failure";
import { MATERIALS_BUCKET } from "@/lib/supabase/buckets";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

const LONG_EDGE_PX = 2000;

const JPEG_QUALITY = 85;

/**
 * Where pdf.js reads the fonts and character maps it needs for text. A plain
 * path with a trailing slash: pdf.js reads it with `fs`, and a `file://` URL
 * fails there. `next.config.ts` ships these folders to the deployed function.
 */
const PDFJS_DIR = path.join(process.cwd(), "node_modules/pdfjs-dist");
const STANDARD_FONTS_PATH = path.join(PDFJS_DIR, "standard_fonts/");
const CMAPS_PATH = path.join(PDFJS_DIR, "cmaps/");

/**
 * unpdf's bundled pdf.js loads fonts with `fetch()`, which cannot read local
 * files, and falls back to system fonts. A deployed function has none, so text
 * vanished from the page images. The installed pdfjs-dist reads them from disk.
 */
definePDFJSModule(() => import("pdfjs-dist/legacy/build/pdf.mjs"));

/** The app's own canvas package, which `next.config.ts` ships to the function. */
const canvasImport = () => import("@napi-rs/canvas");

export type RenderedPage = {
  jpeg: Uint8Array;
  /** Almost all white: nothing for a page call to read. */
  blank: boolean;
};

export async function openPdf(bytes: Uint8Array) {
  // pdf.js would otherwise create canvases (masks, patterns) with its own
  // `require("@napi-rs/canvas")` from the pnpm store, which the deployed
  // function lacks (docs/agents/notes/pdf-page-rendering.md).
  const { createCanvas, Path2D, DOMMatrix } = await canvasImport();
  // Rendering needs these globals, and only pdf.js's own require of the
  // canvas package sets them: when that cannot resolve, a render fails with
  // "Path2D is not defined".
  Object.assign(globalThis, {
    Path2D: globalThis.Path2D ?? Path2D,
    DOMMatrix: globalThis.DOMMatrix ?? DOMMatrix,
  });
  class CanvasFactory {
    create(width: number, height: number) {
      if (width <= 0 || height <= 0) throw new Error("Invalid canvas size");
      const canvas = createCanvas(width, height);
      return { canvas, context: canvas.getContext("2d") };
    }
    // The context pdf.js draws a page itself into.
    getNoAlphaContext(canvas: ReturnType<typeof createCanvas>) {
      return canvas.getContext("2d", { alpha: false });
    }
    reset(
      target: { canvas: { width: number; height: number } },
      width: number,
      height: number,
    ) {
      target.canvas.width = width;
      target.canvas.height = height;
    }
    destroy(target: { canvas: unknown; context: unknown }) {
      target.canvas = null;
      target.context = null;
    }
  }
  // pdf.js takes ownership of the buffer, so give it a copy.
  const pdf = await getDocumentProxy(new Uint8Array(bytes), {
    // Draw glyphs from the bundled fonts, the same on every machine.
    useSystemFonts: false,
    disableFontFace: true,
    standardFontDataUrl: STANDARD_FONTS_PATH,
    cMapUrl: CMAPS_PATH,
    cMapPacked: true,
    CanvasFactory,
  });

  async function pageText(pageNumber: number): Promise<string> {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    return content.items
      .map((item) =>
        "str" in item ? `${item.str}${item.hasEOL ? "\n" : ""}` : "",
      )
      .join("");
  }

  return {
    pageCount: pdf.numPages,
    pageText,
    async pageTexts(): Promise<string[]> {
      const texts: string[] = [];
      for (let page = 1; page <= pdf.numPages; page++) {
        texts.push(await pageText(page));
      }
      return texts;
    },
    async renderPage(pageNumber: number): Promise<RenderedPage> {
      const page = await pdf.getPage(pageNumber);
      const { width, height } = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: LONG_EDGE_PX / Math.max(width, height),
      });
      const canvas = createCanvas(
        Math.round(viewport.width),
        Math.round(viewport.height),
      );
      await page.render({
        canvas: canvas as unknown as HTMLCanvasElement,
        viewport,
      }).promise;
      // A canvas has one context, so this is the one pdf.js drew into.
      const pixels = canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height);
      const jpeg = await canvas.encode("jpeg", JPEG_QUALITY);
      page.cleanup();
      return { jpeg: new Uint8Array(jpeg), blank: isBlankRender(pixels.data) };
    },
  };
}

type OpenedPdf = Awaited<ReturnType<typeof openPdf>>;

/**
 * Opens a PDF Material from Storage. A missing file or one that is no
 * readable PDF fails with the file's reason for the Student; a Storage
 * failure does not.
 */
export async function openMaterialPdf(
  supabase: AdminSupabase,
  storagePath: string,
): Promise<OpenedPdf> {
  const { data, error } = await supabase.storage
    .from(MATERIALS_BUCKET)
    .download(storagePath);
  if (error?.message === "Object not found") {
    throw parseFailureError(fileUnreadableReason);
  }
  if (error) failed(`Reading ${storagePath}`, error);
  const bytes = new Uint8Array(await data.arrayBuffer());
  try {
    return await openPdf(bytes);
  } catch {
    throw parseFailureError(fileUnreadableReason);
  }
}

/** A Material's pages for a page call: each one's image and text layer. */
type PageSource = {
  /** Null for a blank page, which needs no call. */
  image(pageNumber: number): Promise<{
    bytes: Uint8Array;
    mediaType: string;
  } | null>;
  text(pageNumber: number): Promise<string | null>;
};

/**
 * Opens a Material from Storage for reading its pages: a PDF's pages as
 * JPEG renders with their text layer, an image as its own one page without
 * one.
 */
export async function pageSource(
  supabase: AdminSupabase,
  material: { media_type: string; storage_path: string },
): Promise<PageSource> {
  if (material.media_type !== "application/pdf") {
    const { data, error } = await supabase.storage
      .from(MATERIALS_BUCKET)
      .download(material.storage_path);
    if (error) failed(`Reading ${material.storage_path}`, error);
    const bytes = new Uint8Array(await data.arrayBuffer());
    return {
      image: async () => ({ bytes, mediaType: material.media_type }),
      text: async () => null,
    };
  }
  const pdf = await openMaterialPdf(supabase, material.storage_path);
  return {
    async image(pageNumber) {
      const page = await pdf.renderPage(pageNumber);
      return page.blank ? null : { bytes: page.jpeg, mediaType: "image/jpeg" };
    },
    text: (pageNumber) => pdf.pageText(pageNumber),
  };
}
