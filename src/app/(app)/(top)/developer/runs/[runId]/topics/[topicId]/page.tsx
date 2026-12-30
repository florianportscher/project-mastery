import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireDeveloper } from "@/features/auth/server";
import { TopicView } from "@/features/developer";
import { getRunTopics } from "@/features/developer/server";
import { topicStoryPath } from "@/lib/developer-paths";

export const metadata: Metadata = {
  title: "What a topic holds",
};

export default async function TopicStoryPage({
  params,
}: PageProps<"/developer/runs/[runId]/topics/[topicId]">) {
  const { runId, topicId } = await params;
  await requireDeveloper(topicStoryPath(runId, topicId));
  const topics = await getRunTopics(runId);
  if (!topics?.map.topics.some(({ id }) => id === topicId)) notFound();

  return <TopicView topics={topics} topicId={topicId} />;
}
