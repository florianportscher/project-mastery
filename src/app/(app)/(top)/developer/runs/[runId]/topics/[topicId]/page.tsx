import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireDeveloper } from "@/features/auth/server";
import { TopicView } from "@/features/developer";
import { getTopicStory } from "@/features/developer/server";
import { topicStoryPath } from "@/lib/developer-paths";

export const metadata: Metadata = {
  title: "Where a topic came from",
};

export default async function TopicStoryPage({
  params,
}: PageProps<"/developer/runs/[runId]/topics/[topicId]">) {
  const { runId, topicId } = await params;
  await requireDeveloper(topicStoryPath(runId, topicId));
  const story = await getTopicStory(runId, topicId);
  if (!story) notFound();

  return <TopicView story={story} />;
}
