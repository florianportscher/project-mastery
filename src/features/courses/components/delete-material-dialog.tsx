"use client";

import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
import { deleteMaterial } from "@/features/courses/server/actions";
import type { MaterialListItem } from "@/features/courses/types";

type DeleteMaterialDialogProps = {
  material: MaterialListItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once it is deleted. */
  onDeleted?: () => Promise<unknown>;
};

export function DeleteMaterialDialog({
  material,
  open,
  onOpenChange,
  onDeleted,
}: DeleteMaterialDialogProps) {
  return (
    <ConfirmDeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Delete material?"
      description={
        material.versionsBefore.length > 0
          ? `The new version of “${material.name}” will be deleted for good, and the one before it stays.`
          : `“${material.name}” will be deleted for good, and with it the topics that only this file teaches. A topic you have begun stays in your list. This cannot be undone.`
      }
      onConfirm={async () => {
        const result = await deleteMaterial({ materialId: material.id });
        if (result.ok) void onDeleted?.().catch(console.error);
        return result;
      }}
    />
  );
}
