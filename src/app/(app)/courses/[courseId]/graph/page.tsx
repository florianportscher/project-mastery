import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GraphScreen } from "@/features/chapters";
import { getGraphPage } from "@/features/chapters/server";

export const metadata: Metadata = {
  title: "Graph",
};

export default async function GraphRoute({
  params,
}: PageProps<"/courses/[courseId]/graph">) {
  const { courseId } = await params;
  const graph = await getGraphPage(courseId);
  if (!graph) notFound();
  return (
    <div className="min-w-0 flex-1 overflow-y-auto">
      <GraphScreen courseId={courseId} graph={graph} />
    </div>
  );
}
