import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageFrame } from "@/components/page-frame";
import { GraphOffer, chapterPath, graphPath } from "@/features/chapters";
import { getGraphPage } from "@/features/chapters/server";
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
  getPreparationStage,
  getSessionStep,
  hasAnsweredTask,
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
  const at = await getSessionStep(courseId);
  if (!at) redirect(planPath(courseId));
  const { step } = at;
  // After the chapter the graph is offered, while no task is answered yet.
  const toTasks =
    from === "chapter" &&
    (step.kind === "task" ||
      (step.kind === "preparing" && step.what === "tasks"));
  if (toTasks) {
    const [graph, answered] = await Promise.all([
      getGraphPage(courseId),
      hasAnsweredTask(at.sessionId),
    ]);
    if (graph && graph.loose.length > 0 && !answered)
      return (
        <GraphOffer
          graphHref={`${graphPath(courseId)}?from=session`}
          skipHref={
            step.kind === "task" ? taskPath(courseId, step.taskId) : null
          }
          waiting={graph.loose.length}
        >
          <Preparing courseId={courseId} what="tasks" stage={null} />
        </GraphOffer>
      );
  }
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
      return (
        <PageFrame>
          <Preparing
            courseId={courseId}
            what={step.what}
            stage={await getPreparationStage(courseId)}
          />
        </PageFrame>
      );
    case "failed":
      return (
        <PageFrame>
          <Preparing courseId={courseId} what={null} stage={null} />
        </PageFrame>
      );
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
