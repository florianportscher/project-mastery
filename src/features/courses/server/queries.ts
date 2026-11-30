import "server-only";
import { cache } from "react";
import { z } from "zod";
import {
  findCourse,
  listCourses,
} from "@/features/courses/server/course-store";
import { listMaterials } from "@/features/courses/server/material-store";
import type {
  CourseListItem,
  CourseWithCounts,
  MaterialListItem,
} from "@/features/courses/types";
import { getUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

/**
 * Reads for pages, as the signed-in Student of the request. Signed out, they
 * read as empty without redirecting: each page guards itself with
 * `requireUser`.
 */

/** The signed-in Student's Courses, most recently updated first. */
export async function getCourseList(): Promise<CourseWithCounts[]> {
  if (!(await getUser())) return [];
  return listCourses(await createClient());
}

/**
 * The signed-in Student's Materials in a Course, in Course order. Empty for
 * another Student's Course.
 */
export async function getMaterialList(
  courseId: string,
): Promise<MaterialListItem[]> {
  if (!(await getUser())) return [];
  return listMaterials(await createClient(), courseId);
}

/**
 * The signed-in Student's Course, or null when the id is malformed, unknown
 * or another Student's Course (show not-found). Cached per request, so a
 * layout and its page share one read.
 */
export const getCourse = cache(
  async (courseId: string): Promise<CourseListItem | null> => {
    if (!z.uuid().safeParse(courseId).success) return null;
    if (!(await getUser())) return null;
    return findCourse(await createClient(), courseId);
  },
);
