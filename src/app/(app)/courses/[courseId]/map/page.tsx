import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DemoWelcome } from "@/features/auth";
import { isDemoUser } from "@/features/auth/server";
import { briefPath } from "@/features/brief";
import { materialsPath } from "@/features/courses";
import { getCourse } from "@/features/courses/server";
import { CourseMap, courseMapPath } from "@/features/knowledge-map";
import {
  getKnowledgeMap,
  loadCourseTopics,
} from "@/features/knowledge-map/server";
import { requireUser } from "@/lib/auth/user";

export const metadata: Metadata = {
  title: "Course map",
};

export default async function CourseMapPage({
  params,
}: PageProps<"/courses/[courseId]/map">) {
  const { courseId } = await params;
  await requireUser(courseMapPath(courseId));
  const [course, map, topics, demo] = await Promise.all([
    getCourse(courseId),
    getKnowledgeMap(courseId),
    loadCourseTopics(courseId),
    isDemoUser(),
  ]);
  if (!course) notFound();

  return (
    <CourseMap
      courseName={course.name}
      materialsHref={materialsPath(courseId)}
      map={map}
      // A client component: only the fields it shows go to the browser.
      topics={topics.map(({ id, parentId, name, centralQuestion, kcs }) => ({
        id,
        parentId,
        name,
        centralQuestion,
        kcs,
      }))}
      welcome={
        demo && (
          <DemoWelcome
            courseName={course.name}
            materialsHref={materialsPath(courseId)}
            briefHref={briefPath(courseId)}
          />
        )
      }
    />
  );
}
