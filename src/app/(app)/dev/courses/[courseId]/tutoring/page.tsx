import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BOXES, TutoringBox, devTutoringPath } from "@/features/dev-inspector";
import {
  describeCalls,
  getCourseName,
  requireDeveloper,
} from "@/features/dev-inspector/server";

export const metadata: Metadata = {
  title: "How tutoring works · Developer",
};

/** How tutoring works as built: the same for every Course. */
export default async function DevTutoringPage({
  params,
}: PageProps<"/dev/courses/[courseId]/tutoring">) {
  const { courseId } = await params;
  await requireDeveloper(devTutoringPath(courseId));
  if ((await getCourseName(courseId)) === null) notFound();
  return (
    <div className="space-y-3 pb-8">
      {Object.entries(BOXES).map(([id, box]) => (
        <TutoringBox key={id} box={box} calls={describeCalls(box.calls)} />
      ))}
    </div>
  );
}
