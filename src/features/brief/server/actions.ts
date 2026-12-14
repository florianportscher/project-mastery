"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { setExamAnswer } from "@/features/brief/server/exam-answers";
import { getUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";
import {
  parseActionInput,
  signedOut,
  type ActionResult,
} from "@/lib/validation/action";

const examSchema = z.object({
  courseId: z.uuid(),
  examId: z.uuid(),
  old: z.boolean().optional(),
  reserved: z.boolean().optional(),
});

/**
 * The Brief panel's switches: marks a found exam as an old exam, or keeps
 * it for the Mock exam, without the AI (`setExamAnswer`).
 */
export async function setExam(
  input: z.input<typeof examSchema>,
): Promise<ActionResult> {
  const parsed = parseActionInput(examSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await getUser())) return signedOut;
  const { courseId, examId, ...change } = parsed.data;
  const refusal = await setExamAnswer(
    await createClient(),
    courseId,
    examId,
    change,
  );
  if (refusal) return { ok: false, message: refusal };
  revalidatePath(`/courses/${courseId}`, "layout");
  return { ok: true, data: undefined };
}
