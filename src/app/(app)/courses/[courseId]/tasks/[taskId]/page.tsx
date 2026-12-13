import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { planPath } from "@/features/plan";
import { TaskView, taskPath } from "@/features/tasks";
import { getTaskPage } from "@/features/tasks/server";
import { requireUser } from "@/lib/auth/user";

export const metadata: Metadata = {
  title: "Task",
};

// Feedback on an answer is one call a Student waits for.
export const maxDuration = 300;

export default async function TaskPage({
  params,
}: PageProps<"/courses/[courseId]/tasks/[taskId]">) {
  const { courseId, taskId } = await params;
  await requireUser(taskPath(courseId, taskId));
  const task = await getTaskPage(courseId, taskId);
  if (!task) notFound();
  return (
    <TaskView courseId={courseId} planHref={planPath(courseId)} task={task} />
  );
}
