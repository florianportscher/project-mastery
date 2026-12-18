import type { Metadata } from "next";
import { DEV_PATH, DeveloperCourses } from "@/features/dev-inspector";
import {
  getDeveloperCourses,
  requireDeveloper,
} from "@/features/dev-inspector/server";

export const metadata: Metadata = {
  title: "Developer",
};

/** The developer's Courses. Not found in production and for other accounts. */
export default async function DevPage() {
  await requireDeveloper(DEV_PATH);
  return <DeveloperCourses courses={await getDeveloperCourses()} />;
}
