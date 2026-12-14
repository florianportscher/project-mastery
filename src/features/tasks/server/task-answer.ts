import "server-only";
import { z } from "zod";
import { loadCourseLanguage } from "@/features/ingestion/server";
import type { AnswerKey } from "@/features/knowledge-map/server";
import { loadSources } from "@/features/plan/server";
import {
  kcVerdicts,
  stepText,
  type JudgedStep,
  type TaskStep,
} from "@/features/tasks/domain/verdicts";
import type { Json } from "@/lib/supabase/database.types";
import { UNIQUE_VIOLATION } from "@/lib/supabase/error-codes";
import { failed } from "@/lib/supabase/failed";
import { isAdminClient, type Supabase } from "@/lib/supabase/types";

/**
 * A task of the Student with its answer, as the answering functions read
 * and store it. Everything runs on the Student's session client, so
 * Row Level Security keeps it to their own tasks. An answer is settled once
 * its verdicts are in `results`.
 */

/** A help entry of an answer: a hint, a side question, or the solution. */
export type HelpEntry = {
  kind: "hint" | "question" | "solution";
  question: string | null;
  reply: string;
  /** The indexes of the steps it gave away. */
  steps: number[];
};

const stepsSchema = z.array(
  z.object({
    kcId: z.string(),
    shows: z.string(),
    part: z.string().nullable().catch(null),
  }),
);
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
const helpListSchema = z.array(
  z.object({
    kind: z.enum(["hint", "question", "solution"]),
    question: z.string().nullable(),
    reply: z.string(),
    steps: z.array(z.number().int()),
  }),
);
const keysSchema = z.array(
  z.object({ label: z.string(), value: z.string(), anyOrder: z.boolean() }),
);

export type AnswerRow = {
  id: string;
  text: string | null;
  photos: string[];
  read: string | null;
  help: HelpEntry[];
  judgement: JudgedStep[] | null;
  correction: string | null;
  corrected: JudgedStep[] | null;
  settled: boolean;
};

export type TaskRow = {
  id: string;
  owner: string;
  courseId: string;
  sessionId: string | null;
  /** The Mock exam it belongs to; null for a session's task. */
  examRunId: string | null;
  /** Why the AI is unsure of its solution; null when it is sure. */
  unsure: string | null;
  statement: string;
  pictures: string[];
  steps: TaskStep[];
  solution: string | null;
  finalAnswers: AnswerKey[];
  kcIds: string[];
  answer: AnswerRow | null;
};

const asList = (value: Json | null) => (Array.isArray(value) ? value : []);

/** A task of the Student with its answer; null for none or a quick question. */
export async function loadTask(
  supabase: Supabase,
  taskId: string,
): Promise<TaskRow | null> {
  const { data, error } = await supabase
    .from("tasks")
    .select(
      "id, owner, course_id, session_id, exam_run_id, unsure, kind, statement, pictures, steps, solution, final_answers, task_kcs(kc_id), answers(id, text, photos, read, help, judgement, correction, corrected_judgement, created_at)",
    )
    .eq("id", taskId)
    .maybeSingle();
  if (error) failed("Loading the task", error);
  if (!data || data.kind === "quick") return null;
  const row = [...data.answers].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  )[0];
  let answer: AnswerRow | null = null;
  if (row) {
    const results = await supabase
      .from("results")
      .select("id")
      .eq("answer_id", row.id)
      .limit(1);
    if (results.error) failed("Loading the answer's results", results.error);
    answer = {
      id: row.id,
      text: row.text,
      photos: z.array(z.string()).parse(asList(row.photos)),
      read: row.read,
      help: helpListSchema.parse(asList(row.help)),
      judgement:
        row.judgement === null ? null : judgementSchema.parse(row.judgement),
      correction: row.correction,
      corrected:
        row.corrected_judgement === null
          ? null
          : judgementSchema.parse(row.corrected_judgement),
      settled: results.data.length > 0,
    };
  }
  return {
    id: data.id,
    owner: data.owner,
    courseId: data.course_id,
    sessionId: data.session_id,
    examRunId: data.exam_run_id,
    unsure: data.unsure,
    statement: data.statement,
    pictures: z.array(z.string()).parse(asList(data.pictures)),
    steps: stepsSchema.parse(asList(data.steps)),
    solution: data.solution,
    finalAnswers: keysSchema.parse(asList(data.final_answers)),
    kcIds: data.task_kcs.map((link) => link.kc_id),
    answer,
  };
}

/** The task's answer, made empty when there is none yet. */
export async function ensureAnswer(
  supabase: Supabase,
  task: TaskRow,
): Promise<AnswerRow> {
  if (task.answer) return task.answer;
  const { data, error } = await supabase
    .from("answers")
    .insert({ course_id: task.courseId, task_id: task.id })
    .select("id")
    .single();
  if (error?.code === UNIQUE_VIOLATION) {
    // Another request made it first: both share it.
    const there = await supabase
      .from("answers")
      .select("id")
      .eq("task_id", task.id)
      .single();
    if (there.error) failed("Loading the answer", there.error);
    return { ...EMPTY_ANSWER, id: there.data.id };
  }
  if (error) failed("Storing the answer", error);
  return {
    ...EMPTY_ANSWER,
    id: data.id,
  };
}

const EMPTY_ANSWER: AnswerRow = {
  id: "",
  text: null,
  photos: [],
  read: null,
  help: [],
  judgement: null,
  correction: null,
  corrected: null,
  settled: false,
};

export async function updateAnswer(
  supabase: Supabase,
  answerId: string,
  fields: {
    text?: string | null;
    photos?: string[];
    read?: string | null;
    help?: HelpEntry[];
    judgement?: JudgedStep[];
    correction?: string | null;
    corrected_judgement?: JudgedStep[];
  },
) {
  const { error } = await supabase
    .from("answers")
    .update(fields)
    .eq("id", answerId);
  if (error) failed("Storing the answer", error);
}

/**
 * Stores a judgement only if the answer has none in `column` yet; of two
 * requests at once, one wins. False for the other, which stores nothing.
 */
export async function claimJudgement(
  supabase: Supabase,
  answerId: string,
  column: "judgement" | "corrected_judgement",
  fields: Parameters<typeof updateAnswer>[2],
): Promise<boolean> {
  const { data, error } = await supabase
    .from("answers")
    .update(fields)
    .eq("id", answerId)
    .is(column, null)
    .select("id");
  if (error) failed("Storing the answer", error);
  return data.length > 0;
}

export const callScope = (task: TaskRow, traceName: string) => ({
  studentId: task.owner,
  task: "tutoring" as const,
  traceName,
  metadata: {
    courseId: task.courseId,
    taskId: task.id,
    ...(task.sessionId ? { sessionId: task.sessionId } : {}),
    ...(task.examRunId ? { examRunId: task.examRunId } : {}),
  },
});

/** What the calls read about a task: its language, KC names and pictures. */
export async function loadContext(supabase: Supabase, task: TaskRow) {
  const [language, links, sources] = await Promise.all([
    loadCourseLanguage(supabase, task.courseId),
    supabase
      .from("prerequisite_links")
      .select("from_kc")
      .eq("course_id", task.courseId)
      .in("to_kc", task.kcIds),
    task.pictures.length > 0
      ? loadSources(supabase, task.courseId, task.kcIds)
      : null,
  ]);
  if (links.error) failed("Loading the Prerequisites", links.error);
  const own = new Set(task.kcIds);
  const prerequisiteIds = [
    ...new Set(links.data.map((link) => link.from_kc)),
  ].filter((id) => !own.has(id));
  const kcs = await supabase
    .from("kcs")
    .select("id, name, description")
    .eq("course_id", task.courseId)
    .is("retired_at", null)
    .in("id", [...own, ...prerequisiteIds]);
  if (kcs.error) failed("Loading the KCs", kcs.error);
  const kc = new Map(kcs.data.map((row) => [row.id, row]));
  const description = new Map(
    (sources?.exercises ?? []).flatMap((e) =>
      e.pictures.map((p) => [p.ref, p.description] as const),
    ),
  );
  return {
    language: language.name,
    pictures: task.pictures.flatMap((ref) => description.get(ref) ?? []),
    steps: task.steps.map((step) => ({
      kc: kc.get(step.kcId)?.name ?? "",
      shows: stepText(step),
    })),
    prerequisites: prerequisiteIds.flatMap((id) => kc.get(id) ?? []),
  };
}

/**
 * Stores one verdict per KC of a settled answer, on the Student's day. The
 * admin client names the owner, which the session client's default sets.
 */
export async function settle(
  supabase: Supabase,
  task: TaskRow,
  answer: AnswerRow,
  day: string,
) {
  const givenAway = new Set(answer.help.flatMap((entry) => entry.steps));
  const verdicts = kcVerdicts({
    kcIds: task.kcIds,
    steps: task.steps,
    first: answer.judgement,
    corrected: answer.corrected,
    givenAway,
    unsure: Boolean(task.unsure),
  });
  const { error } = await supabase.from("results").insert(
    verdicts.map((v) => ({
      ...(isAdminClient(supabase) ? { owner: task.owner } : {}),
      course_id: task.courseId,
      answer_id: answer.id,
      kc_id: v.kcId,
      verdict: v.verdict,
      day,
      mistake: v.mistake,
    })),
  );
  if (error) failed("Storing the verdicts", error);
}
