import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Materials, materialsPath } from "@/features/courses";
import { getCourse, getMaterialList } from "@/features/courses/server";
import { requireUser } from "@/lib/auth/user";
import { isProductionDeployment } from "@/lib/deployment-env";

export const metadata: Metadata = {
  title: "Materials",
};

export default async function MaterialsPage({
  params,
}: PageProps<"/courses/[courseId]/materials">) {
  const { courseId } = await params;
  const user = await requireUser(materialsPath(courseId));
  const [course, materials] = await Promise.all([
    getCourse(courseId),
    getMaterialList(courseId),
  ]);
  if (!course) notFound();

  return (
    <Materials
      ownerId={user.id}
      courseId={course.id}
      developer={!isProductionDeployment()}
      materials={materials}
    />
  );
}
