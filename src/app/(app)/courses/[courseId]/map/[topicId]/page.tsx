import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { newChatPath } from "@/features/chat";
import { materialChunksPath, pagesLabel } from "@/features/courses";
import { chunkAnchor } from "@/features/ingestion/server";
import { TopicDetail, topicPath } from "@/features/knowledge-map";
import {
  getKnowledgeMap,
  loadCourseTopics,
} from "@/features/knowledge-map/server";
import { getPriorities } from "@/features/priorities/server";
import {
  StudyTopicButton,
  TopicChoiceControls,
  topicBadges,
} from "@/features/study";
import { getKcLearning, getStudyState } from "@/features/study/server";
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
  const [map, topics, priorities, learning, study] = await Promise.all([
    getKnowledgeMap(courseId),
    loadCourseTopics(courseId),
    getPriorities(courseId),
    getKcLearning(courseId),
    getStudyState(courseId),
  ]);
  const topic = topics.find(({ id }) => id === topicId);
  if (!topic) notFound();
  const scope = study.scope.find(({ id }) => id === topicId);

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
      priorities={priorities}
      learning={learning}
      details={!isProductionDeployment()}
      startControl={
        <StudyTopicButton
          topicId={topicId}
          chatHref={newChatPath(courseId)}
          lastMinutes={study.lastMinutes}
        />
      }
      controls={
        <TopicChoiceControls
          courseId={courseId}
          topicId={topicId}
          choice={
            scope?.pinnedAt
              ? "pinned"
              : scope?.status === "skipped"
                ? "skipped"
                : null
          }
        />
      }
      study={study.topics[topic.id]}
      badges={scope ? topicBadges(scope) : []}
    />
  );
}
