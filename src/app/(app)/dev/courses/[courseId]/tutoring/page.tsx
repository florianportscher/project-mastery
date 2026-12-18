import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  BOXES,
  OpenBox,
  SessionView,
  TUTORING_CHANGES,
  devTutoringPath,
  type BoxId,
} from "@/features/dev-inspector";
import {
  describeCalls,
  getCourseName,
  requireDeveloper,
} from "@/features/dev-inspector/server";

export const metadata: Metadata = {
  title: "How tutoring works · Developer",
};

const isBox = (value: unknown): value is BoxId =>
  typeof value === "string" && Object.hasOwn(BOXES, value);

/** How tutoring works as built: the same for every Course. */
export default async function DevTutoringPage({
  params,
  searchParams,
}: PageProps<"/dev/courses/[courseId]/tutoring">) {
  const { courseId } = await params;
  const { box } = await searchParams;
  await requireDeveloper(devTutoringPath(courseId));
  if ((await getCourseName(courseId)) === null) notFound();
  const changes = TUTORING_CHANGES;
  const open = isBox(box) ? box : null;
  return (
    <div className="pb-8">
      <SessionView openBox={open} changes={changes} />
      {open && (
        <OpenBox
          id={open}
          calls={describeCalls(BOXES[open].calls)}
          changes={changes}
        />
      )}
    </div>
  );
}
