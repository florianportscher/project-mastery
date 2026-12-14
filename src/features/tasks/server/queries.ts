import "server-only";
import { z } from "zod";
import { exerciseLabel } from "@/features/knowledge-map/server";
import { taskPath } from "@/features/tasks/domain/task-paths";
import { stepText, type JudgedStep } from "@/features/tasks/domain/verdicts";
import { shownStatement } from "@/features/tasks/domain/shown-statement";
import { loadTask } from "@/features/tasks/server/task-answer";
import { requireUser } from "@/lib/auth/user";
import { MATERIALS_BUCKET } from "@/lib/supabase/buckets";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import type { Supabase } from "@/lib/supabase/types";

type PictureBox = { left: number; top: number; right: number; bottom: number };

/** What a task's page shows. */
export type TaskPage = {
  id: string;
  /** The signed-in Student, whose folder the photos go to. */
  owner: string;
  /** "From Sheet 3 p. 2", or "Written by the AI". */
  origin: string;
  statement: string;
  pictures: Array<{
    materialId: string;
    page: number;
    box: PictureBox | null;
    description: string;
  }>;
  /** Not started, awaiting its one correction, or settled. */
  stage: "answering" | "correcting" | "settled";
  typed: string | null;
  photos: Array<{ path: string; url: string }>;
  /** What the AI read from the photos; the Student may correct it. */
  read: string | null;
  /** The part label of each step, for the feedback; never what a step shows. */
  parts: Array<string | null>;
  /** The AI could not confirm its own solution: nothing counts in the plan. */
  unsure: boolean;
  /** The judgement of the steps, and after the correction. */
  feedback: JudgedStep[] | null;
  corrected: JudgedStep[] | null;
  /** Hints and side questions, in order. */
  help: Array<{
    kind: "hint" | "question";
    question: string | null;
    reply: string;
  }>;
  /** The solution, once the Student opened it. */
  solution: string | null;
  /** One verdict per KC once settled, which the Student may dispute. */
  results: Array<{
    id: string;
    name: string;
    verdict: string;
    mistake: string | null;
    disputed: boolean;
  }>;
};

const picturesSchema = z
  .array(
    z.object({
      description: z.string(),
      box: z.object({
        left: z.number(),
        top: z.number(),
        right: z.number(),
        bottom: z.number(),
      }),
    }),
  )
  .nullable()
  .catch(null);

const REF = /^([A-Za-z0-9-]+)#(\d+)\/(\d+)$/;

/** A task's pictures with their boxes on the page, from their references. */
export async function resolvePictures(
  supabase: Supabase,
  pictureRefs: string[],
): Promise<TaskPage["pictures"]> {
  const refs = pictureRefs.flatMap((ref) => {
    const m = REF.exec(ref);
    return m
      ? [{ materialId: m[1]!, page: Number(m[2]), picture: Number(m[3]) }]
      : [];
  });
  if (refs.length === 0) return [];
  const stored = await supabase
    .from("material_pages")
    .select("material_id, page_number, pictures")
    .in("material_id", [...new Set(refs.map((r) => r.materialId))])
    .in("page_number", [...new Set(refs.map((r) => r.page))]);
  if (stored.error) failed("Loading the pictures", stored.error);
  return refs.map((ref) => {
    const row = stored.data.find(
      (r) => r.material_id === ref.materialId && r.page_number === ref.page,
    );
    const picture = picturesSchema.parse(row?.pictures)?.[ref.picture - 1];
    return {
      materialId: ref.materialId,
      page: ref.page,
      box: picture?.box ?? null,
      description: picture?.description ?? "A picture of the page",
    };
  });
}

/**
 * A task of the signed-in Student with their answer so far, for its page.
 * Null when the task is unknown, another Student's, of another Course or a
 * quick question.
 */
export async function getTaskPage(
  courseId: string,
  taskId: string,
): Promise<TaskPage | null> {
  const user = await requireUser(taskPath(courseId, taskId));
  if (
    !z.uuid().safeParse(courseId).success ||
    !z.uuid().safeParse(taskId).success
  )
    return null;
  const supabase = await createClient();
  const task = await loadTask(supabase, taskId);
  if (!task || task.courseId !== courseId) return null;
  const answer = task.answer;

  const [pictures, meta, signed, results] = await Promise.all([
    resolvePictures(supabase, task.pictures),
    supabase
      .from("tasks")
      .select(
        "kind, exercises(chunks!exercises_question_chunk_id_fkey(heading, page_from, materials(name)))",
      )
      .eq("id", taskId)
      .single(),
    answer && answer.photos.length > 0
      ? supabase.storage
          .from(MATERIALS_BUCKET)
          .createSignedUrls(answer.photos, 3600)
      : null,
    answer?.settled
      ? supabase
          .from("results")
          .select("id, verdict, mistake, disputed, kcs(name)")
          .eq("answer_id", answer.id)
          .order("created_at")
      : null,
  ]);
  if (meta.error) failed("Loading the task", meta.error);
  if (signed?.error) failed("Loading the photos", signed.error);
  if (results?.error) failed("Loading the verdicts", results.error);

  const chunk = meta.data.exercises?.chunks;
  const origin =
    meta.data.kind === "exercise" && chunk?.materials
      ? `From ${exerciseLabel({ heading: chunk.heading, materialName: chunk.materials.name, pageFrom: chunk.page_from })}`
      : meta.data.kind === "own"
        ? "Your exercise"
        : "Written by the AI";

  const shown = answer?.help.some((entry) => entry.kind === "solution");
  return {
    id: task.id,
    owner: user.id,
    origin,
    statement: shownStatement(task.statement, pictures.length > 0),
    pictures,
    stage: answer?.settled
      ? "settled"
      : answer?.judgement
        ? "correcting"
        : "answering",
    typed: answer?.text ?? null,
    photos: (signed?.data ?? []).flatMap((entry) =>
      entry.signedUrl && entry.path
        ? [{ path: entry.path, url: entry.signedUrl }]
        : [],
    ),
    read: answer?.read ?? null,
    parts: task.steps.map((step) => step.part ?? null),
    unsure: Boolean(task.unsure),
    feedback: answer?.judgement ?? null,
    corrected: answer?.corrected ?? null,
    help: (answer?.help ?? []).flatMap((entry) =>
      entry.kind === "solution"
        ? []
        : [{ kind: entry.kind, question: entry.question, reply: entry.reply }],
    ),
    solution: shown
      ? (task.solution ??
        task.steps.map((s, i) => `${i + 1}. ${stepText(s)}`).join("\n"))
      : null,
    results: (results?.data ?? []).map((row) => ({
      id: row.id,
      name: row.kcs?.name ?? "",
      verdict: row.verdict,
      mistake: row.mistake,
      disputed: row.disputed,
    })),
  };
}
