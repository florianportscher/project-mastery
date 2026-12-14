import "server-only";
import type {
  BriefToolActions,
  SaveBriefInput,
  SetExamScopeInput,
} from "@/features/brief/ai/tools";
import {
  isIntakeDone,
  type BriefContext,
} from "@/features/brief/domain/intake";
import { askedExamIds } from "@/features/brief/domain/old-exams";
import {
  addBriefNote,
  saveBrief,
  type BriefFieldsUpdate,
} from "@/features/brief/server/brief-store";
import {
  SAT_EXAM_REFUSAL,
  satExamIds,
} from "@/features/brief/server/exam-answers";
import { storeExamScope } from "@/features/brief/server/exam-scopes";
import type { BriefUIMessage } from "@/features/brief/types";
import {
  referencesOf,
  resolveReferences,
} from "@/features/brief/domain/references";
import { messageText } from "@/lib/ai/reply";
import type { Supabase } from "@/lib/supabase/types";

/** Null, as the models send for a field they leave out, means "not given". */
const given = <T>(value: T | null | undefined) => value ?? undefined;

/** Text as `setExamScope` compares it: lower case, whitespace collapsed. */
const plain = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

/** What `setExamScope` answers when a reference resolved to nothing. */
const FAILED_TOPIC = "Not saved: no such Topic. Nothing changed.";

/**
 * The ids behind the references a tool call gave, or the refusal that names
 * the valid ones. `ids` is null when the call did not give the field.
 */
function resolveInput(
  label: string,
  names: Map<string, string>,
  given: readonly string[] | undefined,
): { ids: string[] | null; refusal: string | null } {
  if (given === undefined) return { ids: null, refusal: null };
  const { ids, unknown } = resolveReferences(names, given);
  if (unknown.length === 0) return { ids, refusal: null };
  const valid = [...names.values()];
  return {
    ids: null,
    refusal: `Not saved: ${unknown.join(", ")} ${unknown.length === 1 ? "is" : "are"} no ${label} reference. Nothing changed. ${valid.length > 0 ? `Valid references: ${valid.join(", ")}.` : `There is no ${label} to point at yet.`}`,
  };
}

/**
 * What the Brief's tools do, as the signed-in Student, to the Course's
 * Brief. `context` holds the Course's Materials, found exams and Topics
 * when the reply started, `messages` the conversation the reply answers.
 * Each tool writes in one transaction, so a failed call changes nothing.
 */
export function briefToolActions(
  supabase: Supabase,
  courseId: string,
  context: BriefContext,
  messages: BriefUIMessage[],
): BriefToolActions {
  const studentTexts = messages
    .filter(({ role }) => role === "user")
    .map(({ parts }) => messageText(parts));
  const asked = askedExamIds(
    messages,
    isIntakeDone(context.fields) || !context.mapBuilt
      ? []
      : context.foundExams.map(({ id }) => id),
  );
  const refs = referencesOf(context);

  return {
    async saveBrief(input: SaveBriefInput) {
      const fields: BriefFieldsUpdate = Object.fromEntries(
        Object.entries({
          exam_date: given(input.examDate),
          goal: given(input.goal),
          open_book: given(input.openBook),
          formula_sheet: given(input.formulaSheet),
          calculator: given(input.calculator),
          scope_confirmed: given(input.scopeConfirmed),
        }).filter(([, value]) => value !== undefined),
      );

      // The tools take references; one that names nothing refuses the whole
      // call, so "Saved." never stands before an error.
      const excluded = resolveInput(
        "Material",
        refs.materials,
        given(input.excludedMaterialIds),
      );
      const exams = resolveInput("exam", refs.exams, given(input.examIds));
      const storedOld = new Set(context.exams.map(({ id }) => id));
      const oldExamIds = new Map(
        [...refs.exams].filter(([id]) =>
          exams.ids ? exams.ids.includes(id) : storedOld.has(id),
        ),
      );
      const reserved = resolveInput(
        "old exam",
        oldExamIds,
        given(input.reservedExamIds),
      );
      if (exams.ids) {
        const sat = await satExamIds(supabase, courseId);
        if (sat.some((id) => !exams.ids?.includes(id)))
          return `Not saved: ${SAT_EXAM_REFUSAL} Nothing changed.`;
      }
      const refused = [excluded, exams, reserved].find((r) => r.refusal);
      if (refused?.refusal) return refused.refusal;
      if (reserved.ids) fields.reserved_exam_answered = true;

      await saveBrief(supabase, courseId, fields, {
        excludedMaterialIds: excluded.ids,
        examIds: exams.ids,
        askedExamIds: asked,
        language: given(input.courseLanguage)?.trim() || null,
        reservedExamIds: reserved.ids,
        similarity: given(input.similarity) ?? null,
        goalShare: given(input.goalShare) ?? null,
      });
      return "Saved.";
    },

    async addNote(text) {
      return (await addBriefNote(supabase, courseId, text))
        ? "Saved."
        : "Not saved: the notes are full. Nothing changed.";
    },

    async setExamScope(input: SetExamScopeInput) {
      const topic = resolveInput("Topic", refs.topics, [input.topicId]);
      if (topic.refusal || !topic.ids?.[0]) {
        return topic.refusal ?? FAILED_TOPIC;
      }
      const topicId = topic.ids[0];
      const words = given(input.words) ?? null;
      if (input.scope !== null) {
        // The Student confirms: their words must come from their messages.
        const said = words !== null && plain(words) !== "";
        if (
          !said ||
          !studentTexts.some((text) => plain(text).includes(plain(words)))
        ) {
          return "Not saved: words must quote the Student's own confirmation from their message. Ask the Student to confirm it in their own words first. Nothing changed.";
        }
      }
      const stored = await storeExamScope(supabase, courseId, {
        topicId,
        scope: input.scope,
        words: input.scope === null ? null : words,
      });
      if (!stored)
        return "Not saved: the Brief was not found. Nothing changed.";
      return input.scope === null ? "Removed." : "Saved.";
    },
  };
}
