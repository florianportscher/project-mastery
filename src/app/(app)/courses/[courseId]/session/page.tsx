import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { chapterPath } from "@/features/chapters";
import { isDeveloper } from "@/features/dev-inspector/server";
import { SendToDeveloper } from "@/features/dev-inspector";
import { planPath } from "@/features/plan";
import {
  Preparing,
  QuickQuestions,
  SessionEnd,
  sessionPath,
} from "@/features/session";
import {
  getSessionEnd,
  getSessionQuestions,
  getSessionStep,
} from "@/features/session/server";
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
    case "end": {
      const [end, developer] = await Promise.all([
        getSessionEnd(courseId, at.sessionId),
        isDeveloper(),
      ]);
      if (!end) notFound();
      return (
        <SessionEnd
          courseId={courseId}
          sessionId={at.sessionId}
          end={end}
          planHref={planPath(courseId)}
          developer={
            developer && (
              <SendToDeveloper
                courseId={courseId}
                sessionId={at.sessionId}
                sent={false}
              />
            )
          }
        />
      );
    }
  }
}
