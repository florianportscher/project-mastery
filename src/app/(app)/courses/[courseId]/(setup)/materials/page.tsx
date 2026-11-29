import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { countMaterialChats } from "@/features/chat/server";
import { Materials, materialsPath } from "@/features/courses";
import { getCourse, getMaterialList } from "@/features/courses/server";
import { isDeveloper } from "@/features/dev-inspector/server";
import { MapBuildState } from "@/features/knowledge-map";
import { getKnowledgeMap } from "@/features/knowledge-map/server";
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
  const [course, materials, map, developer] = await Promise.all([
    getCourse(courseId),
    getMaterialList(courseId),
    getKnowledgeMap(courseId),
    isDeveloper(),
  ]);
  if (!course) notFound();

  return (
    <>
      <div className="mx-auto w-full max-w-4xl px-4 pt-6 sm:px-6">
        <MapBuildState map={map} checkDetails={!isProductionDeployment()} />
      </div>
      <Materials
        ownerId={user.id}
        courseId={course.id}
        developer={developer}
        materials={materials}
        countMaterialChats={countMaterialChats}
      />
    </>
  );
}
