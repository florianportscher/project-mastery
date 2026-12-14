import "server-only";
import { z } from "zod";
import {
  examEndsAt,
  isUnseen,
  taskResult,
  type TaskResult,
} from "@/features/tasks/domain/exam";
import { stepText, type JudgedStep } from "@/features/tasks/domain/verdicts";
import { shownStatement } from "@/features/tasks/domain/shown-statement";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/** What the Mock exam pages read, on the Student's session client. */

type MockExamChoice = {
  id: string;
  name: string;
  /** Reserved and never handed in: the Student hasn't seen it. */
  unseen: boolean;
  /** A run of it was handed in before. */
  seen: boolean;
  exercises: number;
  /** Its Exercises the Student already solved in a task. */
  solved: number;
};

/** A handed-in run, listed so its result can be found again. */
type PastResult = { id: string; examName: string; handedInAt: string };

type OpenRun = {
  id: string;
  examId: string;
  minutes: number;
  prepared: boolean;
  preparationFailed: boolean;
  started: boolean;
};

/** The old exams, unseen first, and the run not handed in yet, if any. */
export async function listMockExams(
  supabase: Supabase,
  courseId: string,
): Promise<{
  exams: MockExamChoice[];
  open: OpenRun | null;
  results: PastResult[];
}> {
  const [exams, runs, exercises] = await Promise.all([
    supabase
      .from("exams")
      .select("id, name, reserved")
      .eq("course_id", courseId)
      .eq("confirmed", true)
      .order("position"),
    supabase
      .from("exam_runs")
      .select(
        "id, exam_id, minutes, prepared_at, preparation_failed, started_at, handed_in_at",
      )
      .eq("course_id", courseId),
    supabase
      .from("exercises")
      .select("id, exam_id")
      .eq("course_id", courseId)
      .not("exam_id", "is", null),
  ]);
  if (exams.error) failed("Loading the old exams", exams.error);
  if (runs.error) failed("Loading the Mock exams", runs.error);
  if (exercises.error) failed("Loading the exams' Exercises", exercises.error);
  // Solved: a task of the Exercise has an answer with verdicts.
  const tasks = await supabase
    .from("tasks")
    .select("id, exercise_id")
    .eq("course_id", courseId)
    .in(
      "exercise_id",
      exercises.data.map((e) => e.id),
    );
  if (tasks.error) failed("Loading the exams' tasks", tasks.error);
  const judged = await supabase
    .from("answers")
    .select("task_id, results!inner(id)")
    .in(
      "task_id",
      tasks.data.map((t) => t.id),
    );
  if (judged.error) failed("Loading the solved tasks", judged.error);
  const solvedTaskIds = new Set(judged.data.map((a) => a.task_id));
  const solved = new Set(
    tasks.data.filter((t) => solvedTaskIds.has(t.id)).map((t) => t.exercise_id),
  );

  const choices = exams.data.map((exam): MockExamChoice => {
    const own = runs.data.filter((run) => run.exam_id === exam.id);
    const handedIn = own.map((run) => ({ handedInAt: run.handed_in_at }));
    const ids = exercises.data.filter((e) => e.exam_id === exam.id);
    return {
      id: exam.id,
      name: exam.name,
      unseen: isUnseen(exam, handedIn),
      seen: handedIn.some((run) => run.handedInAt !== null),
      exercises: ids.length,
      solved: ids.filter((e) => solved.has(e.id)).length,
    };
  });
  const open = runs.data.find((run) => run.handed_in_at === null);
  return {
    exams: choices.toSorted((a, b) => Number(b.unseen) - Number(a.unseen)),
    results: runs.data
      .flatMap((run) =>
        run.handed_in_at
          ? [
              {
                id: run.id,
                examName:
                  exams.data.find((exam) => exam.id === run.exam_id)?.name ??
                  "Mock exam",
                handedInAt: run.handed_in_at,
              },
            ]
          : [],
      )
      .toSorted((a, b) => b.handedInAt.localeCompare(a.handedInAt)),
    open: open
      ? {
          id: open.id,
          examId: open.exam_id,
          minutes: open.minutes,
          prepared: open.prepared_at !== null,
          preparationFailed: open.preparation_failed,
          started: open.started_at !== null,
        }
      : null,
  };
}

type ExamRunTask = {
  id: string;
  statement: string;
  /** References of its pictures: `<material id>#page/picture`. */
  pictures: string[];
  /** Why the AI is unsure of its solution; null when it is sure. */
  unsure: string | null;
  text: string | null;
  photos: string[];
  /** What the AI read from the photos. */
  read: string | null;
  /** The part label of each step, for the feedback; never what a step shows. */
  parts: Array<string | null>;
  /** The worked solution; null before the hand-in. */
  solution: string | null;
  judgement: JudgedStep[] | null;
  result: TaskResult;
  /** Its feedback call failed: the page offers Try again. */
  failed: boolean;
};

type ExamRun = {
  id: string;
  courseId: string;
  examId: string;
  examName: string;
  minutes: number;
  prepared: boolean;
  preparationFailed: boolean;
  startedAt: string | null;
  /** When the clock reaches zero; null before the start. */
  endsAt: string | null;
  handedInAt: string | null;
  gradedAt: string | null;
  /** The tasks in printed order. */
  tasks: ExamRunTask[];
};

const stringsSchema = z.array(z.string()).catch([]);
const stepsSchema = z
  .array(
    z.object({
      kcId: z.string(),
      shows: z.string(),
      part: z.string().nullable().catch(null),
    }),
  )
  .catch([]);
const judgementSchema = z.array(
  z.object({
    step: z.number().int().nullable(),
    kcId: z.string(),
    judgement: z.enum(["right", "slip", "wrong", "open"]),
    reason: z.string(),
    flaws: z
      .array(
        z.object({
          kind: z.enum(["small", "wrong", "missing"]),
          what: z.string(),
        }),
      )
      .optional(),
  }),
);

/** A run of the Student with its tasks and answers; null for none. */
export async function loadExamRun(
  supabase: Supabase,
  runId: string,
): Promise<ExamRun | null> {
  const { data: run, error } = await supabase
    .from("exam_runs")
    .select(
      "id, course_id, exam_id, minutes, prepared_at, preparation_failed, started_at, handed_in_at, graded_at, exams(name)",
    )
    .eq("id", runId)
    .maybeSingle();
  if (error) failed("Loading the Mock exam", error);
  if (!run) return null;
  const tasks = await supabase
    .from("tasks")
    .select(
      "id, created_at, statement, pictures, steps, solution, unsure, exercises(position), answers(text, photos, read, judgement, created_at)",
    )
    .eq("exam_run_id", run.id);
  if (tasks.error) failed("Loading the Mock exam's tasks", tasks.error);
  const printed = tasks.data.toSorted(
    (a, b) =>
      (a.exercises?.position ?? Infinity) -
        (b.exercises?.position ?? Infinity) ||
      a.created_at.localeCompare(b.created_at),
  );
  return {
    id: run.id,
    courseId: run.course_id,
    examId: run.exam_id,
    examName: run.exams?.name ?? "",
    minutes: run.minutes,
    prepared: run.prepared_at !== null,
    preparationFailed: run.preparation_failed,
    startedAt: run.started_at,
    endsAt: run.started_at
      ? examEndsAt(run.started_at, run.minutes).toISOString()
      : null,
    handedInAt: run.handed_in_at,
    gradedAt: run.graded_at,
    tasks: printed.map((task): ExamRunTask => {
      const answer = task.answers.toSorted((a, b) =>
        a.created_at.localeCompare(b.created_at),
      )[0];
      const pictures = stringsSchema.parse(task.pictures ?? []);
      const steps = stepsSchema.parse(task.steps);
      const judgement =
        answer?.judgement == null
          ? null
          : judgementSchema.parse(answer.judgement);
      const text = answer?.text ?? null;
      const photos = stringsSchema.parse(answer?.photos ?? []);
      const answered = Boolean(text?.trim()) || photos.length > 0;
      return {
        id: task.id,
        statement: shownStatement(task.statement, pictures.length > 0),
        pictures,
        unsure: task.unsure,
        text,
        photos,
        read: answer?.read ?? null,
        parts: steps.map((step) => step.part),
        solution: run.handed_in_at
          ? (task.solution ??
            steps.map((s, i) => `${i + 1}. ${stepText(s)}`).join("\n"))
          : null,
        judgement,
        result: taskResult(steps, judgement),
        failed: run.graded_at !== null && answered && judgement === null,
      };
    }),
  };
}
