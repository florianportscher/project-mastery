import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { chapterPath } from "@/features/chapters";
import { planPath } from "@/features/plan";
import { Preparing, QuickQuestions, sessionPath } from "@/features/session";
import { getSessionQuestions, getSessionStep } from "@/features/session/server";
import { taskPath } from "@/features/tasks";
import { requireUser } from "@/lib/auth/user";

export const metadata: Metadata = {
  title: "Session",
};

/** Goes on in the open session at its next step, which every visit calculates. */
export default async function SessionPage({
  params,
  searchParams,
}: PageProps<"/courses/[courseId]/session">) {
  const { courseId } = await params;
  const { from } = await searchParams;
  await requireUser(sessionPath(courseId));
  const at = await getSessionStep(courseId, {
    readChapter: from === "chapter",
  });
  if (!at) redirect(planPath(courseId));
  const { step } = at;
  switch (step.kind) {
    case "chapter":
      redirect(chapterPath(courseId, step.chapterId));
    case "task":
      redirect(taskPath(courseId, step.taskId));
    case "quick":
      return (
        <QuickQuestions
          courseId={courseId}
          session={await getSessionQuestions(at.sessionId, step.taskIds)}
        />
      );
    case "preparing":
      return <Preparing courseId={courseId} what={step.what} />;
    case "failed":
      return <Preparing courseId={courseId} what={null} />;
    case "end":
      return (
        <div className="flex flex-col items-start gap-2">
          <p>This session is done.</p>
          <Link href={planPath(courseId)} className="underline">
            Back to the plan
          </Link>
        </div>
      );
  }
}
