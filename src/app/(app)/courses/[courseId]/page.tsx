import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DemoWelcome } from "@/features/auth";
import { isDemoUser } from "@/features/auth/server";
import { ExamsFoundNotice, briefPath } from "@/features/brief";
import { getUnansweredExamCount } from "@/features/brief/server";
import {
  WithSourcePane,
  examCountdown,
  materialsPath,
} from "@/features/courses";
import { getCourse } from "@/features/courses/server";
import { courseMapPath } from "@/features/knowledge-map";
import { PlanPage, planPath } from "@/features/plan";
import { getPlan } from "@/features/plan/server";
import { OwnStart, StartButton, sessionPath } from "@/features/session";
import { getOpenSession } from "@/features/session/server";
import { requireUser } from "@/lib/auth/user";
import { getTimeZone } from "@/lib/time-zone-server";

export const metadata: Metadata = {
  title: "Plan",
};

export default async function CoursePage({
  params,
}: PageProps<"/courses/[courseId]">) {
  const { courseId } = await params;
  const user = await requireUser(planPath(courseId));
  const [course, view, timeZone, session, demo] = await Promise.all([
    getCourse(courseId),
    getPlan(courseId),
    getTimeZone(),
    getOpenSession(courseId),
    isDemoUser(),
  ]);
  if (!course || !view) notFound();
  const unanswered = await getUnansweredExamCount(courseId);

  return (
    <WithSourcePane courseId={courseId}>
      <div className="min-w-0 flex-1 overflow-y-auto">
        <PlanPage
          courseName={course.name}
          plan={view.plan}
          examLine={examCountdown(view.examDate, new Date(), timeZone)}
          briefHref={briefPath(courseId)}
          courseMapHref={courseMapPath(courseId)}
          levels={view.levels}
          welcome={
            demo && (
              <DemoWelcome
                courseName={course.name}
                materialsHref={materialsPath(courseId)}
                briefHref={briefPath(courseId)}
              />
            )
          }
          start={
            view.plan.entries.length > 0 && (
              <StartButton
                courseId={courseId}
                sessionHref={session?.begun ? sessionPath(courseId) : null}
              />
            )
          }
          notice={<ExamsFoundNotice courseId={courseId} count={unanswered} />}
          own={<OwnStart courseId={courseId} owner={user.id} />}
        />
      </div>
    </WithSourcePane>
  );
}
