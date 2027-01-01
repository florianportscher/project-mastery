"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MaterialFile } from "@/features/courses/components/material-file";
import type { MaterialListItem } from "@/features/courses/types";

/**
 * Shows a Material in a dialog: PDFs in the PDF viewer, images as images.
 * The file loads from a short-lived link the server signs on opening.
 */
export function MaterialViewer({
  material,
  page,
  onClose,
}: {
  material: Pick<MaterialListItem, "id" | "name"> | null;
  /** The 1-based page to open a PDF at. */
  page?: number;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={material !== null}
      onOpenChange={(open) => !open && onClose()}
    >
      <DialogContent
        aria-describedby={undefined}
        className="flex h-[90dvh] flex-col sm:max-w-3xl"
      >
        {material && (
          <>
            <DialogHeader>
              <DialogTitle className="truncate pr-8">
                {material.name}
              </DialogTitle>
            </DialogHeader>
            {/* The dialog has a height of its own, or the PDF viewer grows to
                the height of all pages and cannot scroll to one. */}
            <div className="min-h-0 flex-1 overflow-auto">
              {/* Keyed, so each Material starts loading afresh. */}
              <MaterialFile
                key={material.id}
                materialId={material.id}
                name={material.name}
                page={page}
              />
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
