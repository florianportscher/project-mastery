import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SessionReport, devSessionPath } from "@/features/dev-inspector";
import {
  getCourseName,
  getSessionStory,
  requireDeveloper,
} from "@/features/dev-inspector/server";
import { getTimeZone } from "@/lib/time-zone-server";

export const metadata: Metadata = {
  title: "Session · Developer",
};

/** One session as a report of what happened and what each model call read and wrote, for a developer. */
export default async function DevSessionPage({
  params,
}: PageProps<"/dev/courses/[courseId]/sessions/[sessionId]">) {
  const { courseId, sessionId } = await params;
  await requireDeveloper(devSessionPath(courseId, sessionId));
  if ((await getCourseName(courseId)) === null) notFound();
  const [story, timeZone] = await Promise.all([
    getSessionStory(courseId, sessionId),
    getTimeZone(),
  ]);
  if (!story) notFound();
  return <SessionReport courseId={courseId} {...story} timeZone={timeZone} />;
}
