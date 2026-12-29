import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Materials, materialsPath } from "@/features/courses";
import { getCourse, getMaterialList } from "@/features/courses/server";
import { getProfile } from "@/features/auth/server";
import { requireUser } from "@/lib/auth/user";

export const metadata: Metadata = {
  title: "Materials",
};

export default async function MaterialsPage({
  params,
}: PageProps<"/courses/[courseId]/materials">) {
  const { courseId } = await params;
  const user = await requireUser(materialsPath(courseId));
  const [course, materials, { developer }] = await Promise.all([
    getCourse(courseId),
    getMaterialList(courseId),
    getProfile(),
  ]);
  if (!course) notFound();

  return (
    <Materials
      ownerId={user.id}
      courseId={course.id}
      developer={developer}
      materials={materials}
    />
  );
}
