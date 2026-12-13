import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SummaryPage, summaryPath } from "@/features/chapters";
import { getSummary } from "@/features/chapters/server";
import { WithSourcePane } from "@/features/courses";
import { planPath } from "@/features/plan";
import { requireUser } from "@/lib/auth/user";

export const metadata: Metadata = {
  title: "Summary",
};

export default async function SummaryRoute({
  params,
}: PageProps<"/courses/[courseId]/summary">) {
  const { courseId } = await params;
  await requireUser(summaryPath(courseId));
  const summary = await getSummary(courseId);
  if (!summary) notFound();
  return (
    <WithSourcePane courseId={courseId}>
      <div className="min-w-0 flex-1 overflow-y-auto">
        <SummaryPage summary={summary} planHref={planPath(courseId)} />
      </div>
    </WithSourcePane>
  );
}
