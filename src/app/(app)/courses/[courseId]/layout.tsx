import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { PathBreadcrumb } from "@/components/path-breadcrumb";
import { SettingsProvider, UserMenu } from "@/features/auth";
import { getDisplayName } from "@/features/auth/server";
import { briefPath } from "@/features/brief";
import {
  COURSE_LIST_PATH,
  CourseSwitcher,
  SetupLink,
  materialsPath,
} from "@/features/courses";
import { getCourse, getCourseList } from "@/features/courses/server";
import { DevLink } from "@/features/dev-inspector";
import { isDeveloper } from "@/features/dev-inspector/server";
import {
  CourseMapLink,
  TopicTitle,
  courseMapPath,
} from "@/features/knowledge-map";
import { getTopicNames } from "@/features/knowledge-map/server";
import {
  GraphLink,
  SummaryLink,
  graphPath,
  summaryPath,
} from "@/features/chapters";
import { PlanLink, planPath } from "@/features/plan";
import { MockExamLink, mockExamPath } from "@/features/tasks";
import { getUser } from "@/lib/auth/user";
import { isSidebarOpen } from "@/lib/sidebar-state";

/**
 * Shell inside a Course: the sidebar shows the Course switcher, Plan (home), the Course map,
 * for a developer outside production the developer view, and Setup above the account menu;
 * the top bar shows where in the Course the page is. An unknown or another Student's
 * Course is not found.
 *
 * It only reads the user: each page calls `requireUser` with its own path, so
 * signing in returns there. Layouts also do not re-render on client
 * navigation within the Course, so they cannot guard pages.
 */
export default async function CourseLayout({
  children,
  params,
}: LayoutProps<"/courses/[courseId]">) {
  const { courseId } = await params;
  const [
    user,
    displayName,
    course,
    courses,
    topicNames,
    developer,
    cookieStore,
  ] = await Promise.all([
    getUser(),
    getDisplayName(),
    getCourse(courseId),
    getCourseList(),
    getTopicNames(courseId),
    isDeveloper(),
    cookies(),
  ]);
  // Signed out, the page sends the Student to sign in instead.
  if (!user) return children;
  if (!course) notFound();
  const courseCrumb = { href: planPath(courseId), label: course.name };
  const setupCrumb = { href: materialsPath(courseId), label: "Setup" };

  return (
    <SettingsProvider email={user.email} displayName={displayName}>
      <AppShell
        defaultOpen={isSidebarOpen(cookieStore)}
        homeHref={COURSE_LIST_PATH}
        header={
          <>
            <CourseSwitcher course={course} courses={courses} />
            <PlanLink courseId={course.id} />
            <SummaryLink courseId={course.id} />
            <GraphLink courseId={course.id} />
            <MockExamLink courseId={course.id} />
            <CourseMapLink courseId={course.id} />
            {developer && <DevLink courseId={course.id} />}
          </>
        }
        breadcrumb={
          <PathBreadcrumb
            sections={[
              {
                path: materialsPath(course.id),
                label: "Materials",
                parents: [courseCrumb, setupCrumb],
                href: materialsPath(course.id),
              },
              {
                path: briefPath(course.id),
                label: "Brief",
                parents: [courseCrumb, setupCrumb],
              },
              { path: planPath(course.id), label: course.name, exact: true },
              {
                path: `${planPath(course.id)}/chapters`,
                label: "Chapter",
                parents: [courseCrumb],
              },
              {
                path: `${planPath(course.id)}/tasks`,
                label: "Task",
                parents: [courseCrumb],
              },
              {
                path: `${planPath(course.id)}/session`,
                label: "Session",
                parents: [courseCrumb],
              },
              {
                path: summaryPath(course.id),
                label: "Summary",
                parents: [courseCrumb],
              },
              {
                path: graphPath(course.id),
                label: "Graph",
                parents: [courseCrumb],
              },
              {
                path: mockExamPath(course.id),
                label: "Mock exam",
                parents: [courseCrumb],
              },
              {
                path: courseMapPath(course.id),
                label: "Course map",
                parents: [courseCrumb],
                href: courseMapPath(course.id),
                detail: <TopicTitle courseId={course.id} topics={topicNames} />,
              },
            ]}
          />
        }
        footer={
          <>
            <SetupLink
              href={materialsPath(course.id)}
              paths={[materialsPath(course.id), briefPath(course.id)]}
            />
            <UserMenu />
          </>
        }
      >
        {children}
      </AppShell>
    </SettingsProvider>
  );
}
