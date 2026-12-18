import Link from "next/link";
import { devCoursePath } from "@/features/dev-inspector/domain/dev-paths";

/** The developer's Courses, each opening its developer area. */
export function DeveloperCourses({
  courses,
}: {
  courses: Array<{ id: string; name: string }>;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">Developer</h1>
      {courses.length === 0 ? (
        <p className="text-sm text-muted-foreground">No Courses yet.</p>
      ) : (
        <ul className="space-y-1">
          {courses.map((course) => (
            <li key={course.id}>
              <Link
                href={devCoursePath(course.id)}
                className="text-blue-700 hover:underline dark:text-blue-300"
              >
                {course.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
