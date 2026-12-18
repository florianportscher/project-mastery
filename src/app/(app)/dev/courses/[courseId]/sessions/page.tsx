import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SessionList, devSessionsPath } from "@/features/dev-inspector";
import {
  getCourseName,
  getSessionList,
  requireDeveloper,
} from "@/features/dev-inspector/server";
import { getTimeZone } from "@/lib/time-zone-server";

export const metadata: Metadata = {
  title: "Sessions · Developer",
};

/** The Course's sessions with their calls and cost, for a developer. */
export default async function DevSessionsPage({
  params,
}: PageProps<"/dev/courses/[courseId]/sessions">) {
  const { courseId } = await params;
  await requireDeveloper(devSessionsPath(courseId));
  if ((await getCourseName(courseId)) === null) notFound();
  const [{ sessions, calls }, timeZone] = await Promise.all([
    getSessionList(courseId),
    getTimeZone(),
  ]);
  return (
    <SessionList
      courseId={courseId}
      sessions={sessions}
      calls={calls}
      timeZone={timeZone}
    />
  );
}
