"use client";

import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
import { deleteCourse } from "@/features/courses/server/actions";
import type { CourseWithCounts } from "@/features/courses/types";

type DeleteCourseDialogProps = {
  course: CourseWithCounts;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

function deletedWith({ name, materialCount }: CourseWithCounts): string {
  const along =
    materialCount > 0
      ? ` and its ${materialCount} ${materialCount === 1 ? "material" : "materials"}`
      : "";
  return `“${name}”${along} will be deleted for good. This cannot be undone.`;
}

export function DeleteCourseDialog({
  course,
  open,
  onOpenChange,
}: DeleteCourseDialogProps) {
  return (
    <ConfirmDeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Delete course?"
      description={deletedWith(course)}
      onConfirm={() => deleteCourse({ courseId: course.id })}
    />
  );
}
