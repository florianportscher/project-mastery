import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { PathBreadcrumb } from "@/components/path-breadcrumb";
import { SettingsProvider, UserMenu } from "@/features/auth";
import { getDisplayName } from "@/features/auth/server";
import { briefPath } from "@/features/brief";
import {
  ChatList,
  ChatListProvider,
  ChatTitle,
  newChatPath,
} from "@/features/chat";
import { getChatList } from "@/features/chat/server";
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
import { getUser } from "@/lib/auth/user";
import { isSidebarOpen } from "@/lib/sidebar-state";

/**
 * Shell inside a Course: the sidebar shows the Course switcher, Home (the
 * Course map), for a developer outside production the developer view, the
 * Course's Chats with a `+` for a new one, and Setup above the account menu;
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
    chats,
    topicNames,
    developer,
    cookieStore,
  ] = await Promise.all([
    getUser(),
    getDisplayName(),
    getCourse(courseId),
    getCourseList(),
    getChatList(courseId),
    getTopicNames(courseId),
    isDeveloper(),
    cookies(),
  ]);
  // Signed out, the page sends the Student to sign in instead.
  if (user && !course) notFound();
  const courseCrumb = {
    href: courseMapPath(courseId),
    label: course?.name ?? "",
  };
  const setupCrumb = { href: materialsPath(courseId), label: "Setup" };

  return (
    <SettingsProvider email={user?.email} displayName={displayName}>
      <ChatListProvider courseId={courseId} chats={chats}>
        <AppShell
          defaultOpen={isSidebarOpen(cookieStore)}
          homeHref={COURSE_LIST_PATH}
          header={
            course && (
              <>
                <CourseSwitcher course={course} courses={courses} />
                <CourseMapLink courseId={course.id} />
                {developer && <DevLink courseId={course.id} />}
              </>
            )
          }
          content={course && <ChatList />}
          breadcrumb={
            course && (
              <PathBreadcrumb
                trail={[]}
                sections={[
                  {
                    path: newChatPath(course.id),
                    label: "New chat",
                    exact: true,
                    parents: [courseCrumb],
                  },
                  {
                    path: newChatPath(course.id),
                    label: <ChatTitle />,
                    parents: [courseCrumb],
                  },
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
                  // `mockExamPath` takes a Mock exam's id; this is its parent.
                  {
                    path: `/courses/${course.id}/mock`,
                    label: "Mock exam",
                    parents: [courseCrumb],
                  },
                  {
                    path: courseMapPath(course.id),
                    label: course.name,
                    href: courseMapPath(course.id),
                    detail: (
                      <TopicTitle courseId={course.id} topics={topicNames} />
                    ),
                  },
                ]}
              />
            )
          }
          footer={
            user && (
              <>
                {course && (
                  <SetupLink
                    href={materialsPath(course.id)}
                    paths={[materialsPath(course.id), briefPath(course.id)]}
                  />
                )}
                <UserMenu email={user.email} displayName={displayName} />
              </>
            )
          }
        >
          {children}
        </AppShell>
      </ChatListProvider>
    </SettingsProvider>
  );
}
