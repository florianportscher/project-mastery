"use client";

import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
import { deleteMaterial } from "@/features/courses/server/actions";
import type { MaterialListItem } from "@/features/courses/types";

type DeleteMaterialDialogProps = {
  material: MaterialListItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function DeleteMaterialDialog({
  material,
  open,
  onOpenChange,
}: DeleteMaterialDialogProps) {
  return (
    <ConfirmDeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Delete material?"
      description={`“${material.name}” will be deleted for good. This cannot be undone.`}
      onConfirm={() => deleteMaterial({ materialId: material.id })}
    />
  );
}
