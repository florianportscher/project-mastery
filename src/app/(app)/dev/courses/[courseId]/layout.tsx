import Link from "next/link";
import { DevTabs } from "@/features/dev-inspector";
import { getCourseName, isDeveloper } from "@/features/dev-inspector/server";
import { courseMapPath } from "@/features/knowledge-map";

/**
 * The developer area of a Course: its name, the way back and the tabs. For
 * anyone but a developer with this Course it shows nothing of its own, and
 * each page signs in or answers 404 by itself.
 */
export default async function DevCourseLayout({
  children,
  params,
}: LayoutProps<"/dev/courses/[courseId]">) {
  const { courseId } = await params;
  const name = (await isDeveloper()) ? await getCourseName(courseId) : null;
  if (name === null) return children;
  return (
    <div className="mx-auto w-full max-w-5xl space-y-3 px-4 pt-4">
      <Link
        href={courseMapPath(courseId)}
        className="text-xs text-muted-foreground"
      >
        ← Course
      </Link>
      <h1 className="text-xl font-semibold">{name}</h1>
      <DevTabs courseId={courseId} />
      {children}
    </div>
  );
}
