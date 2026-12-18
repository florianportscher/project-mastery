import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  BOXES,
  OpenBox,
  SessionReport,
  TUTORING_CHANGES,
  devSessionPath,
  isBox,
} from "@/features/dev-inspector";
import {
  describeCalls,
  getCourseName,
  getSessionStory,
  requireDeveloper,
} from "@/features/dev-inspector/server";
import { localDay } from "@/lib/time-zone";
import { getTimeZone } from "@/lib/time-zone-server";

export const metadata: Metadata = {
  title: "Session · Developer",
};

/**
 * One session as a report of what happened and what each model call read
 * and wrote, for a developer; How this works opens a step's panel beside it.
 */
export default async function DevSessionPage({
  params,
  searchParams,
}: PageProps<"/dev/courses/[courseId]/sessions/[sessionId]">) {
  const { courseId, sessionId } = await params;
  const { box } = await searchParams;
  await requireDeveloper(devSessionPath(courseId, sessionId));
  if ((await getCourseName(courseId)) === null) notFound();
  const [story, timeZone] = await Promise.all([
    getSessionStory(courseId, sessionId),
    getTimeZone(),
  ]);
  if (!story) notFound();
  return (
    <>
      <SessionReport courseId={courseId} {...story} timeZone={timeZone} />
      {isBox(box) && (
        <OpenBox
          id={box}
          calls={describeCalls(BOXES[box].calls)}
          changes={TUTORING_CHANGES}
          sessionDay={localDay(story.header.startedAt, timeZone)}
        />
      )}
    </>
  );
}
