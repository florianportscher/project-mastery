import "server-only";
import { loadFoundExams, saveBrief } from "@/features/brief/server/brief-store";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/**
 * The panel's switches for a found exam: `old` says whether it is an old
 * exam, `reserved` whether the Student keeps it for the Mock exam; a field
 * left out stays as it is. Only an old exam can be reserved, switching
 * **Old exam** off also releases it, and an exam a submitted Mock exam
 * sat stays an old exam. Returns a refusal the Student can read, or null
 * when it stored the change. It goes through `saveBrief`, as the AI's tool
 * does, so both follow the same rules.
 */
export async function setExamAnswer(
  supabase: Supabase,
  courseId: string,
  examId: string,
  change: { old?: boolean; reserved?: boolean },
): Promise<string | null> {
  const exams = await loadFoundExams(supabase, courseId);
  if (!exams.some(({ id }) => id === examId)) {
    return "This exam was not found.";
  }
  const old = new Set(
    exams.filter(({ confirmed }) => confirmed === true).map(({ id }) => id),
  );
  const reserved = new Set(
    exams.filter((exam) => exam.reserved).map(({ id }) => id),
  );

  if (change.old === false) {
    if ((await satExamIds(supabase, courseId)).includes(examId)) {
      return SAT_EXAM_REFUSAL;
    }
    old.delete(examId);
    reserved.delete(examId);
  }
  if (change.old === true) old.add(examId);
  if (change.reserved === true) {
    if (!old.has(examId))
      return "Only an old exam can be kept for the Mock exam.";
    reserved.add(examId);
  }
  if (change.reserved === false) reserved.delete(examId);

  await saveBrief(
    supabase,
    courseId,
    change.reserved === undefined ? {} : { reserved_exam_answered: true },
    {
      excludedMaterialIds: null,
      examIds: [...old],
      askedExamIds: [examId],
      language: null,
      reservedExamIds: [...reserved],
    },
  );
  return null;
}

/** How many found exams the Student has not answered yet. */
export async function countUnansweredExams(
  supabase: Supabase,
  courseId: string,
): Promise<number> {
  const { data, error } = await supabase
    .from("exams")
    .select("id")
    .eq("course_id", courseId)
    .is("confirmed", null);
  if (error) failed("Loading the exams", error);
  return data.length;
}

export const SAT_EXAM_REFUSAL =
  "A Mock exam already used this exam, so it stays an old exam.";

/** The found exams a submitted Mock exam used: they stay old exams. */
export async function satExamIds(
  supabase: Supabase,
  courseId: string,
): Promise<string[]> {
  const { data, error } = await supabase
    .from("mock_exams")
    .select("reserved_exam_id")
    .eq("course_id", courseId)
    .eq("status", "submitted")
    .not("reserved_exam_id", "is", null);
  if (error) failed("Loading the final mock exams", error);
  return data.flatMap(({ reserved_exam_id }) =>
    reserved_exam_id ? [reserved_exam_id] : [],
  );
}
