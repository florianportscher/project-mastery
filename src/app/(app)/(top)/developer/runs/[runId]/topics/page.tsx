import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireDeveloper } from "@/features/auth/server";
import { TopicsView } from "@/features/developer";
import { getRunTopics } from "@/features/developer/server";
import { runTopicsPath } from "@/lib/developer-paths";

export const metadata: Metadata = {
  title: "Topics and materials",
};

export default async function RunTopicsPage({
  params,
}: PageProps<"/developer/runs/[runId]/topics">) {
  const { runId } = await params;
  await requireDeveloper(runTopicsPath(runId));
  const topics = await getRunTopics(runId);
  if (!topics) notFound();

  return <TopicsView topics={topics} />;
}
