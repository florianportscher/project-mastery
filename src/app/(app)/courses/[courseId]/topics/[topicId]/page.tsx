import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { topicPath } from "@/features/courses";
import { getCourse } from "@/features/courses/server";
import { Topic } from "@/features/tutoring";
import { getTopicState } from "@/features/tutoring/server";
import { requireUser } from "@/lib/auth/user";

export const metadata: Metadata = {
  title: "Topic",
};

export default async function TopicPage({
  params,
}: PageProps<"/courses/[courseId]/topics/[topicId]">) {
  const { courseId, topicId } = await params;
  await requireUser(topicPath(courseId, topicId));
  if (!(await getCourse(courseId))) notFound();
  const state = await getTopicState(courseId, topicId);
  if (!state) notFound();

  // Keyed, so nothing typed on one topic's page shows up on the next.
  return (
    <Topic key={topicId} courseId={courseId} topicId={topicId} state={state} />
  );
}
