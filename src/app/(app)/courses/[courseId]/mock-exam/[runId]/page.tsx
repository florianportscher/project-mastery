import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageFrame } from "@/components/page-frame";
import { planPath } from "@/features/plan";
import { MockExamRun } from "@/features/tasks";
import { getMockExamRunPage } from "@/features/tasks/server";

export const metadata: Metadata = {
  title: "Mock exam",
};

export default async function MockExamRunRoute({
  params,
}: PageProps<"/courses/[courseId]/mock-exam/[runId]">) {
  const { courseId, runId } = await params;
  const run = await getMockExamRunPage(courseId, runId);
  if (!run) notFound();
  return (
    <PageFrame title={`Mock exam: ${run.examName}`}>
      <MockExamRun
        courseId={courseId}
        planHref={planPath(courseId)}
        run={run}
      />
    </PageFrame>
  );
}
