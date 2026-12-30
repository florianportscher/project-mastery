import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { PathBreadcrumb } from "@/components/path-breadcrumb";
import { SettingsProvider, UserMenu } from "@/features/auth";
import { getProfile } from "@/features/auth/server";
import {
  COURSE_LIST_PATH,
  CourseNav,
  coursePath,
  CourseSwitcher,
  materialsPath,
  topicsPath,
} from "@/features/courses";
import { getCourse, getCourseList } from "@/features/courses/server";
import { getUser } from "@/lib/auth/user";
import { isSidebarOpen } from "@/lib/sidebar-state";

/**
 * Shell inside a Course: the sidebar shows the Course switcher above the
 * account menu, the top bar where in the Course the page is. An unknown or
 * another Student's Course is not found.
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
  const [user, profile, course, courses, cookieStore] = await Promise.all([
    getUser(),
    getProfile(),
    getCourse(courseId),
    getCourseList(),
    cookies(),
  ]);
  // Signed out, the page sends the Student to sign in instead.
  if (!user) return children;
  if (!course) notFound();

  return (
    <SettingsProvider email={user.email} {...profile}>
      <AppShell
        defaultOpen={isSidebarOpen(cookieStore)}
        homeHref={COURSE_LIST_PATH}
        header={
          <>
            <CourseSwitcher course={course} courses={courses} />
            <CourseNav courseId={course.id} />
          </>
        }
        breadcrumb={
          <PathBreadcrumb
            sections={[
              { path: coursePath(course.id), label: course.name, exact: true },
              {
                path: materialsPath(course.id),
                label: "Materials",
                parents: [{ href: coursePath(course.id), label: course.name }],
                href: materialsPath(course.id),
              },
              {
                path: topicsPath(course.id),
                label: "Topic",
                parents: [{ href: coursePath(course.id), label: course.name }],
              },
            ]}
          />
        }
        footer={<UserMenu />}
      >
        {children}
      </AppShell>
    </SettingsProvider>
  );
}
