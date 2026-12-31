import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Materials, materialsPath } from "@/features/courses";
import { getCourse, getMaterialList } from "@/features/courses/server";
import { getProfile } from "@/features/auth/server";
import {
  followDeletion,
  followReading,
  PreparationNotice,
  waitForFiles,
} from "@/features/tutoring";
import { getPreparationState } from "@/features/tutoring/server";
import { requireUser } from "@/lib/auth/user";

export const metadata: Metadata = {
  title: "Materials",
};

export default async function MaterialsPage({
  params,
}: PageProps<"/courses/[courseId]/materials">) {
  const { courseId } = await params;
  const user = await requireUser(materialsPath(courseId));
  const [course, materials, { developer }, preparation] = await Promise.all([
    getCourse(courseId),
    getMaterialList(courseId),
    getProfile(),
    getPreparationState(courseId),
  ]);
  if (!course) notFound();

  return (
    <Materials
      ownerId={user.id}
      courseId={course.id}
      developer={developer}
      materials={materials}
      notice={<PreparationNotice courseId={course.id} state={preparation} />}
      onUploading={waitForFiles.bind(null, {
        courseId: course.id,
        isUploading: true,
      })}
      onReading={followReading.bind(null, course.id)}
      onDeleted={followDeletion.bind(null, { courseId: course.id })}
    />
  );
}
