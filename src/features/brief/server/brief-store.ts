import "server-only";
import type { Database, Json } from "@/lib/supabase/database.types";
import { allRows } from "@/lib/supabase/all-rows";
import {
  FOREIGN_KEY_VIOLATION,
  INSUFFICIENT_PRIVILEGE,
  UNIQUE_VIOLATION,
} from "@/lib/supabase/error-codes";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";
import {
  loadAdminChunks,
  loadCourseLanguage,
} from "@/features/ingestion/server";
import { distinctAdminTexts } from "@/features/brief/domain/admin-texts";
import {
  confirmedExams,
  oldExamQuestion,
  oldExamsPart,
  unaskedExams,
} from "@/features/brief/domain/old-exams";
import {
  OPENING_MESSAGE,
  oldExamsMessageId,
  openingMessageId,
} from "@/features/brief/domain/opening";
import { STATIC_MODEL_ID } from "@/features/brief/domain/static-messages";
import {
  isIntakeDone,
  type BriefTopic,
  type BriefContext,
  type BriefExam,
  type BriefMaterial,
  type OldExam,
} from "@/features/brief/domain/intake";
import { loadExamScopes } from "@/features/brief/server/exam-scopes";
import { loadExcludedMaterialIds } from "@/features/brief/server/excluded-materials";
import type { BriefFields, BriefUIMessage } from "@/features/brief/types";

/**
 * Reads and writes Briefs and their messages as the signed-in Student, so Row
 * Level Security applies: another Student's Brief reads as missing.
 */

type MessageRow = Database["public"]["Tables"]["brief_messages"]["Row"];

/**
 * Creates the Course's Brief and its static opening message when they do not
 * exist yet. Returns false when the Course is not (or no longer) the
 * Student's. Safe to call concurrently: each insert is stored once.
 */
export async function ensureBrief(
  supabase: Supabase,
  courseId: string,
): Promise<boolean> {
  const { error } = await supabase
    .from("briefs")
    .insert({ course_id: courseId });
  // A unique violation means the Brief exists, which is fine. The insert
  // policy and the foreign key refuse a Course that is not the Student's or
  // was deleted.
  if (
    error?.code === INSUFFICIENT_PRIVILEGE ||
    error?.code === FOREIGN_KEY_VIOLATION
  )
    return false;
  if (error && error.code !== UNIQUE_VIOLATION)
    failed("Creating the Brief", error);

  const { error: openingError } = await supabase.from("brief_messages").insert({
    id: openingMessageId(courseId),
    course_id: courseId,
    role: "assistant",
    parts: [{ type: "text", text: OPENING_MESSAGE }],
    model_id: STATIC_MODEL_ID,
  });
  if (openingError && openingError.code !== UNIQUE_VIOLATION) {
    failed("Saving the opening message", openingError);
  }
  return true;
}

/**
 * Opens the Course's Brief as its page does: creates it if needed, asks
 * about exams a build found after intake (`askOldExams`) and returns the
 * messages. Null when the Course is not the Student's.
 */
export async function openBrief(
  supabase: Supabase,
  courseId: string,
): Promise<BriefUIMessage[] | null> {
  if (!(await ensureBrief(supabase, courseId))) return null;
  await askOldExams(supabase, courseId);
  return loadMessages(supabase, courseId);
}

/**
 * Once intake is done, posts one static message, with no model call, that
 * asks whether the exams a build found and the Brief did not ask about yet
 * are old exams (`unaskedExams`). Safe to call concurrently: the message's
 * id derives from the exams', so it is stored once. It carries their ids
 * in a data part, which the model does not see, so the answer marks only
 * them asked (`askedExamIds`).
 */
async function askOldExams(
  supabase: Supabase,
  courseId: string,
): Promise<void> {
  const [brief, exams] = await Promise.all([
    loadBrief(supabase, courseId),
    loadFoundExams(supabase, courseId),
  ]);
  if (!brief || !isIntakeDone(brief.fields)) return;
  const unasked = unaskedExams(exams);
  if (unasked.length === 0) return;

  const { error } = await supabase.from("brief_messages").insert({
    id: oldExamsMessageId(unasked.map(({ id }) => id)),
    course_id: courseId,
    role: "assistant",
    parts: [
      { type: "text", text: oldExamQuestion(unasked) },
      oldExamsPart(unasked.map(({ id }) => id)),
    ],
    model_id: STATIC_MODEL_ID,
  });
  if (error && error.code !== UNIQUE_VIOLATION)
    failed("Asking about old exams", error);
}

function toUIMessage(row: MessageRow): BriefUIMessage {
  const message = {
    id: row.id,
    role: row.role as BriefUIMessage["role"],
    parts: row.parts as unknown as BriefUIMessage["parts"],
  };
  return row.role === "assistant"
    ? {
        ...message,
        metadata: { ...(row.model_id && { modelId: row.model_id }) },
      }
    : message;
}

/** A Brief's messages in order. Not validated: run `validateUIMessages` before model calls. */
export async function loadMessages(
  supabase: Supabase,
  courseId: string,
): Promise<BriefUIMessage[]> {
  const { data, error } = await supabase
    .from("brief_messages")
    .select("id, course_id, owner, role, parts, model_id, created_at")
    .eq("course_id", courseId)
    .order("created_at", { ascending: true });
  if (error) failed("Loading the messages", error);
  return data.map(toUIMessage);
}

/**
 * Stores a message. Returns false when its id is taken, by a message of the
 * Brief or by one the Student cannot see.
 */
export async function saveMessage(
  supabase: Supabase,
  courseId: string,
  message: BriefUIMessage,
): Promise<boolean> {
  const { error } = await supabase.from("brief_messages").insert({
    id: message.id,
    course_id: courseId,
    role: message.role,
    parts: message.parts as unknown as Json[],
    model_id: message.metadata?.modelId ?? null,
  });
  if (error?.code === UNIQUE_VIOLATION) return false;
  if (error) failed("Saving the message", error);
  return true;
}

type BriefUpdate = Database["public"]["Tables"]["briefs"]["Update"];

type FieldsRow = Pick<
  Database["public"]["Tables"]["briefs"]["Row"],
  | "exam_date"
  | "goal"
  | "open_book"
  | "formula_sheet"
  | "calculator"
  | "similarity"
  | "goal_share"
  | "scope_confirmed"
>;

function toFields(row: FieldsRow): BriefFields {
  return {
    examDate: row.exam_date,
    goal: row.goal as BriefFields["goal"],
    openBook: row.open_book,
    formulaSheet: row.formula_sheet,
    calculator: row.calculator,
    similarity: row.similarity as BriefFields["similarity"],
    goalShare: row.goal_share,
    scopeConfirmed: row.scope_confirmed,
  };
}

/**
 * Only the exam fields, for the page layout's intake dot. Its select must
 * differ from `loadBrief`'s: Next shares one response between identical reads
 * of a render, and the layout reads before the page has created the Brief.
 */
export async function loadFields(
  supabase: Supabase,
  courseId: string,
): Promise<BriefFields | null> {
  const { data, error } = await supabase
    .from("briefs")
    .select(
      "exam_date, goal, open_book, formula_sheet, calculator, similarity, goal_share, scope_confirmed",
    )
    .eq("course_id", courseId)
    .maybeSingle();
  if (error) failed("Loading the Brief", error);
  return data && toFields(data);
}

/** The Course's Brief without its messages; null when it has none. */
export async function loadBrief(supabase: Supabase, courseId: string) {
  const { data, error } = await supabase
    .from("briefs")
    .select(
      "exam_date, goal, open_book, formula_sheet, calculator, similarity, goal_share, scope_confirmed, notes, notes_updated_at, reserved_exam_answered",
    )
    .eq("course_id", courseId)
    .maybeSingle();
  if (error) failed("Loading the Brief", error);
  if (!data) return null;
  return {
    fields: toFields(data),
    notes: data.notes,
    notesUpdatedAt: data.notes_updated_at,
    reservedAnswered: data.reserved_exam_answered === true,
  };
}

async function loadMaterials(supabase: Supabase, courseId: string) {
  const { data, error } = await supabase
    .from("materials")
    .select("id, name")
    .eq("course_id", courseId)
    .order("created_at");
  if (error) failed("Loading the Materials", error);
  return data;
}

async function loadFoundExams(
  supabase: Supabase,
  courseId: string,
): Promise<BriefExam[]> {
  return allRows("Loading the exams", (from, to) =>
    supabase
      .from("exams")
      .select("id, name, confirmed, asked, reserved")
      .eq("course_id", courseId)
      .order("position")
      .order("id")
      .range(from, to),
  );
}

/** The Course's Topic tree in tree order, each Topic with its depth. */
export async function loadTopics(
  supabase: Supabase,
  courseId: string,
): Promise<BriefTopic[]> {
  const topics = await allRows("Loading the topics", (from, to) =>
    supabase
      .from("topics")
      .select("id, name, parent_id")
      .eq("course_id", courseId)
      .order("position")
      .range(from, to),
  );
  const depth = new Map<string, number>();
  return topics.map(({ id, name, parent_id }) => {
    const own = parent_id ? (depth.get(parent_id) ?? 0) + 1 : 0;
    depth.set(id, own);
    return { id, name, depth: own };
  });
}

/**
 * What the AI is told about the Course's Brief: its fields and notes, the
 * Course's Materials, oldest first, each marked when the exam excludes it,
 * the exams the build found with the Student's answers, the old exams, the
 * Course language, its Topic tree, the exam scopes and the distinct admin
 * texts. Null when the Course has no Brief.
 */
export async function loadContext(
  supabase: Supabase,
  courseId: string,
): Promise<BriefContext | null> {
  const [
    brief,
    materials,
    foundExams,
    excluded,
    topics,
    examScopes,
    adminChunks,
    language,
    build,
  ] = await Promise.all([
    loadBrief(supabase, courseId),
    loadMaterials(supabase, courseId),
    loadFoundExams(supabase, courseId),
    loadExcludedMaterialIds(supabase, courseId),
    loadTopics(supabase, courseId),
    loadExamScopes(supabase, courseId),
    loadAdminChunks(supabase, courseId),
    loadCourseLanguage(supabase, courseId),
    supabase
      .from("knowledge_map_builds")
      .select("status")
      .eq("course_id", courseId)
      .maybeSingle(),
  ]);
  if (!brief) return null;
  if (build.error) failed("Loading the build", build.error);
  const briefMaterials: BriefMaterial[] = materials.map(({ id, name }) => ({
    id,
    name,
    excluded: excluded.includes(id),
  }));
  return {
    fields: brief.fields,
    notes: brief.notes,
    mapBuilt: build.data?.status === "built",
    reservedExam: {
      answered: brief.reservedAnswered,
      examIds: foundExams.filter((exam) => exam.reserved).map(({ id }) => id),
    },
    materials: briefMaterials,
    foundExams,
    exams: confirmedExams(foundExams),
    language,
    topics,
    examScopes,
    adminTexts: distinctAdminTexts(adminChunks),
  };
}

/**
 * The Course's old exams (`confirmedExams`), read with `supabase`, a
 * Student's session client.
 */
export async function loadOldExams(
  supabase: Supabase,
  courseId: string,
): Promise<OldExam[]> {
  return confirmedExams(await loadFoundExams(supabase, courseId));
}

export type BriefFieldsUpdate = Pick<
  BriefUpdate,
  | "exam_date"
  | "goal"
  | "open_book"
  | "formula_sheet"
  | "calculator"
  | "scope_confirmed"
  | "reserved_exam_answered"
>;

/**
 * Changes the given fields of the Course's Brief and, unless null, makes
 * `excludedMaterialIds` the Materials the exam excludes, `examIds` the
 * Course's confirmed old exams (others that were, or that are among
 * `askedExamIds`, become rejected) and `language` the Course language,
 * marking the exams among `askedExamIds` asked, and `reservedExamIds` the
 * reserved exams (only confirmed ones count), and stores `similarity` and
 * `goalShare` unless null. All or nothing, in one
 * transaction (`save_brief`); throws when it fails.
 */
export async function saveBrief(
  supabase: Supabase,
  courseId: string,
  fields: BriefFieldsUpdate,
  {
    excludedMaterialIds,
    examIds,
    askedExamIds,
    language,
    reservedExamIds,
    similarity = null,
    goalShare = null,
  }: {
    excludedMaterialIds: string[] | null;
    examIds: string[] | null;
    askedExamIds: string[];
    language: string | null;
    reservedExamIds: string[] | null;
    similarity?: BriefFields["similarity"];
    goalShare?: number | null;
  },
): Promise<void> {
  const { data, error } = await supabase.rpc("save_brief", {
    course_id: courseId,
    fields,
    ...(excludedMaterialIds && { excluded_material_ids: excludedMaterialIds }),
    ...(examIds && {
      exam_ids: examIds,
      asked_exam_ids: askedExamIds,
    }),
    ...(language && { course_language: language }),
    ...(reservedExamIds && { reserved_exam_ids: reservedExamIds }),
    ...(similarity && { similarity }),
    ...(goalShare !== null && { goal_share: goalShare }),
  });
  if (error) failed("Saving the Brief", error);
  if (!data) throw new Error("Saving the Brief failed: it does not exist");
}

/**
 * Appends `text` to the notes of the Course's Brief after a blank line, in one
 * update (`add_brief_note`), so concurrent calls keep every statement. False
 * when the notes would grow too long, and nothing changed.
 */
export async function addBriefNote(
  supabase: Supabase,
  courseId: string,
  text: string,
): Promise<boolean> {
  const saved = await callAddBriefNote(supabase, courseId, text);
  if (saved === null) throw new Error("Saving the note failed: no Brief");
  return saved;
}

/** The `add_brief_note` call: null when the Course has no Brief. */
async function callAddBriefNote(
  supabase: Supabase,
  courseId: string,
  text: string,
): Promise<boolean | null> {
  const { data, error } = await supabase.rpc("add_brief_note", {
    course_id: courseId,
    text,
  });
  if (error) failed("Saving the note", error);
  return data;
}
