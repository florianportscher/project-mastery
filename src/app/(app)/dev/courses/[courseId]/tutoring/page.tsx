import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  BOXES,
  CALL_ROUTES,
  HarnessView,
  OpenBox,
  SessionView,
  TutoringViews,
  devTutoringPath,
  isBox,
} from "@/features/dev-inspector";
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
  searchParams,
}: PageProps<"/dev/courses/[courseId]/tutoring">) {
  const { courseId } = await params;
  const { box, view } = await searchParams;
  await requireDeveloper(devTutoringPath(courseId));
  if ((await getCourseName(courseId)) === null) notFound();
  const open = isBox(box) ? box : null;
  const harness = view === "harness";
  return (
    <div className="pb-8">
      <TutoringViews view={harness ? "harness" : "session"} />
      {harness ? (
        <HarnessView
          calls={describeCalls(
            Object.keys(CALL_ROUTES) as Array<keyof typeof CALL_ROUTES>,
          )}
        />
      ) : (
        <SessionView openBox={open} />
      )}
      {open && <OpenBox id={open} calls={describeCalls(BOXES[open].calls)} />}
    </div>
  );
}
