import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { coursePath, materialsPath } from "@/features/courses";
import { getCourse, getMaterialList } from "@/features/courses/server";
import { isParseRunning } from "@/features/ingestion";
import { Study } from "@/features/tutoring";
import { getStudyState } from "@/features/tutoring/server";
import { requireUser } from "@/lib/auth/user";

export const metadata: Metadata = {
  title: "Study",
};

export default async function CoursePage({
  params,
}: PageProps<"/courses/[courseId]">) {
  const { courseId } = await params;
  await requireUser(coursePath(courseId));
  const course = await getCourse(courseId);
  if (!course) notFound();
  const [materials, state] = await Promise.all([
    getMaterialList(courseId),
    getStudyState(courseId),
  ]);
  const count = (is: (parse: (typeof materials)[number]["parse"]) => boolean) =>
    materials.filter(({ parse }) => is(parse)).length;

  return (
    <Study
      course={course}
      materialsHref={materialsPath(courseId)}
      materials={{
        parsed: count(({ status }) => status === "parsed"),
        running: count(isParseRunning),
        failed: count(
          (parse) => parse.status !== "parsed" && !isParseRunning(parse),
        ),
      }}
      state={state}
    />
  );
}
