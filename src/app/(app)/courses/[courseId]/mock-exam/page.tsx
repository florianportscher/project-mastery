import type { Metadata } from "next";
import { notFound } from "next/navigation";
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
    <div className="min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-2xl px-4 pt-6 empty:hidden">
        <ExamsFoundNotice courseId={courseId} count={unanswered} />
      </div>
      <MockExamList courseId={courseId} {...listing} />
    </div>
  );
}
