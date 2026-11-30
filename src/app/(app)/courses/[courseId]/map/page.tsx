import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DemoWelcome } from "@/features/auth";
import { isDemoUser } from "@/features/auth/server";
import { briefPath } from "@/features/brief";
import { materialsPath } from "@/features/courses";
import { getCourse } from "@/features/courses/server";
import { newChatPath } from "@/features/chat";
import { CourseMap, courseMapPath, topicPath } from "@/features/knowledge-map";
import {
  getKnowledgeMap,
  loadCourseTopics,
} from "@/features/knowledge-map/server";
import {
  ExamResultCard,
  mockExamPath,
  CourseStatusLine,
  TodayCard,
  topicBadges,
} from "@/features/study";
import {
  getExamToReport,
  getOpenMockExam,
  getStudyState,
} from "@/features/study/server";
import { requireUser } from "@/lib/auth/user";

export const metadata: Metadata = {
  title: "Course map",
};

export default async function CourseMapPage({
  params,
}: PageProps<"/courses/[courseId]/map">) {
  const { courseId } = await params;
  await requireUser(courseMapPath(courseId));
  const [course, map, topics, study, openMock, examToReport, demo] =
    await Promise.all([
      getCourse(courseId),
      getKnowledgeMap(courseId),
      loadCourseTopics(courseId),
      getStudyState(courseId),
      getOpenMockExam(courseId),
      getExamToReport(courseId),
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
      topicStudies={study.topics}
      statusLine={
        <CourseStatusLine state={study} briefHref={briefPath(courseId)} />
      }
      topicBadges={Object.fromEntries(
        study.scope.map((topic) => [topic.id, topicBadges(topic)]),
      )}
      today={
        <>
          {demo && (
            <DemoWelcome
              courseName={course.name}
              materialsHref={materialsPath(courseId)}
              briefHref={briefPath(courseId)}
              chatHref={newChatPath(courseId)}
            />
          )}
          <TodayCard
            state={study}
            mapHref={courseMapPath(courseId)}
            topicHref={(topicId) => topicPath(courseId, topicId)}
            chatHref={newChatPath(courseId)}
            mock={{
              courseId,
              openHref: openMock && mockExamPath(courseId, openMock),
            }}
          />
          {examToReport && (
            <ExamResultCard courseId={courseId} examDate={examToReport} />
          )}
        </>
      }
    />
  );
}
