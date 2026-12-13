import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { materialChunksPath, pagesLabel } from "@/features/courses";
import { chunkAnchor } from "@/features/ingestion/server";
import { TopicDetail, topicPath } from "@/features/knowledge-map";
import {
  getKnowledgeMap,
  loadCourseTopics,
} from "@/features/knowledge-map/server";
import { getKcLevels } from "@/features/plan/server";
import { requireUser } from "@/lib/auth/user";
import { isProductionDeployment } from "@/lib/deployment-env";

export const metadata: Metadata = {
  title: "Topic",
};

/**
 * A Topic of the Course map: its detail and the KC graph restricted to it.
 * An unknown Topic, or another Student's, is not found.
 */
export default async function TopicPage({
  params,
}: PageProps<"/courses/[courseId]/map/[topicId]">) {
  const { courseId, topicId } = await params;
  await requireUser(topicPath(courseId, topicId));
  const [map, topics, levels] = await Promise.all([
    getKnowledgeMap(courseId),
    loadCourseTopics(courseId),
    getKcLevels(courseId),
  ]);
  const topic = topics.find(({ id }) => id === topicId);
  if (!topic) notFound();

  return (
    <TopicDetail
      courseId={courseId}
      topic={{
        ...topic,
        readingSections: topic.readingSections.map((section) => ({
          label: `${section.materialName}, ${pagesLabel(section.pageFrom, section.pageTo)}`,
          // A section is cut from at least one chunk.
          href: `${materialChunksPath(courseId, section.materialId)}#${chunkAnchor(section.chunkIds[0]!)}`,
        })),
      }}
      topics={topics}
      map={map}
      levels={levels}
      details={!isProductionDeployment()}
    />
  );
}
