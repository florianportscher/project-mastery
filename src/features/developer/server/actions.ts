"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import type { Clearable } from "@/features/developer/domain/clearing";
import { clearCourseDataSchema } from "@/features/developer/schemas";
import { getUser } from "@/lib/auth/user";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import {
  parseActionInput,
  signedOut,
  type ActionResult,
} from "@/lib/validation/action";

/**
 * Deletes a part of what the app stored for a developer's own Course. The
 * database refuses it without the developer flag and while the app works on
 * the Course.
 */
export async function clearCourseData(input: {
  courseId: string;
  what: Clearable;
}): Promise<ActionResult> {
  if (!(await getUser())) return signedOut;
  const parsed = parseActionInput(clearCourseDataSchema, input);
  if (!parsed.ok) return parsed;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("clear_course_data", {
    course_id: parsed.data.courseId,
    what: parsed.data.what,
  });
  if (error) failed("Clearing the course's data", error);
  if (data === "busy") {
    return {
      ok: false,
      message: "The app is working on this course. Wait until it is done.",
    };
  }
  if (data === "reading") {
    return {
      ok: false,
      message:
        "A material is still being read. If that stopped, start it again on the materials page first.",
    };
  }
  if (data !== "cleared") {
    return { ok: false, message: "Only a developer can clear their course." };
  }
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}
