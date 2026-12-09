import type { Metadata } from "next";
import { CourseList } from "@/features/courses";
import { getCourseList } from "@/features/courses/server";
import { requireUser } from "@/lib/auth/user";
import { getTimeZone } from "@/lib/time-zone-server";

export const metadata: Metadata = {
  title: "Courses",
};

export default async function CoursesPage() {
  await requireUser("/courses");
  const courses = await getCourseList();

  return <CourseList courses={courses} timeZone={await getTimeZone()} />;
}
