import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageFrame } from "@/components/page-frame";
import { ExamsFoundNotice } from "@/features/brief";
import { getUnansweredExamCount } from "@/features/brief/server";
import { MockExamList } from "@/features/tasks";
import { getMockExamList } from "@/features/tasks/server";

export const metadata: Metadata = {
  title: "Mock exam",
};

export default async function MockExamRoute({
  params,
}: PageProps<"/courses/[courseId]/mock-exam">) {
  const { courseId } = await params;
  const listing = await getMockExamList(courseId);
  if (!listing) notFound();
  const unanswered = await getUnansweredExamCount(courseId);
  return (
    <PageFrame
      title="Mock exam"
      description="Sit an old exam on time and without help. The feedback comes after you hand in."
    >
      <ExamsFoundNotice courseId={courseId} count={unanswered} />
      <MockExamList courseId={courseId} {...listing} />
    </PageFrame>
  );
}
