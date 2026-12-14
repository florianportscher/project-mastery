import type { Metadata } from "next";
import { notFound } from "next/navigation";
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
  return (
    <div className="min-w-0 flex-1 overflow-y-auto">
      <MockExamList courseId={courseId} {...listing} />
    </div>
  );
}
