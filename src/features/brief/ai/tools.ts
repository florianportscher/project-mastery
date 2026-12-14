import { tool } from "ai";
import { z } from "zod";
import { MAX_BRIEF_NOTES_LENGTH } from "@/features/brief/domain/intake";

// The models may send null for a field they leave out, so null means "not
// given" as undefined does. An answer is changed, never cleared.

export const saveBriefInputSchema = z.object({
  examDate: z.iso.date().nullish().describe("The exam's date as YYYY-MM-DD."),
  goal: z
    .enum(["pass", "good_grade", "master_everything"])
    .nullish()
    .describe("What the Student wants from the exam."),
  goalShare: z
    .number()
    .int()
    .min(1)
    .max(100)
    .nullish()
    .describe(
      "Roughly what share of the exam, in percent, the Student needs for their goal, such as 40 for 40%.",
    ),
  similarity: z
    .enum(["same", "similar", "rough"])
    .nullish()
    .describe(
      "How similar the Student expects the exam to be to the old exams: same (almost the same tasks), similar (the same kinds of tasks, other details) or rough (only roughly alike).",
    ),
  openBook: z.boolean().nullish().describe("Whether the exam is open book."),
  formulaSheet: z
    .boolean()
    .nullish()
    .describe("Whether a formula sheet is allowed."),
  calculator: z
    .boolean()
    .nullish()
    .describe("Whether a calculator is allowed."),
  excludedMaterialIds: z
    .array(z.string())
    .nullish()
    .describe(
      "The references (M1, M2 …) of every Material the exam does not cover. Replaces the stored set; [] includes all.",
    ),
  examIds: z
    .array(z.string())
    .nullish()
    .describe(
      "The references (E1, E2 …) of every found exam that is an old exam, as the Student said. Only once the exams are listed. Replaces the stored set; [] when none is.",
    ),
  scopeConfirmed: z
    .boolean()
    .nullish()
    .describe(
      "True once the Student has answered the scope step: which Materials the exam covers, which are old exams, and whether the exam leaves out or stresses a Topic.",
    ),
  reservedExamIds: z
    .array(z.string())
    .nullish()
    .describe(
      "The references (E1 …) of the old exams the Student keeps unseen for their final Mock exams. Replaces the stored set; [] when they keep none.",
    ),
  courseLanguage: z
    .string()
    .min(2)
    .max(35)
    .nullish()
    .describe(
      "The language the Student wants to study in (Knowledge map and chapters), as an English name such as German. Only when they ask for another than the Course language. A wish about the language of this conversation is not one.",
    ),
});

export type SaveBriefInput = z.infer<typeof saveBriefInputSchema>;

/** What `addNote` takes: one note, a paraphrase of what the Student said. */
export const addNoteInputSchema = z.object({
  text: z
    .string()
    .min(1)
    .max(MAX_BRIEF_NOTES_LENGTH)
    .describe(
      'A neutral third-person paraphrase of what the Student said, in their language, keeping every concrete fact (names, chapters, numbers, a teacher\'s hint). Example: "New to linear algebra; no prior knowledge."',
    ),
});

/**
 * What `setExamScope` takes: one Topic, whether the exam leaves it out or
 * stresses it (null removes the scope), and the Student's words.
 */
const setExamScopeInputSchema = z.object({
  topicId: z
    .string()
    .describe(
      "The Topic's reference (T1, T2 …). A Topic's scope covers the Topics inside it, unless one has its own.",
    ),
  scope: z
    .enum(["excluded", "emphasized"])
    .nullable()
    .describe(
      "excluded when the exam leaves it out, emphasized when it stresses it, null to remove the stored scope.",
    ),
  words: z
    .string()
    .min(1)
    .max(500)
    .nullish()
    .describe(
      "The Student's confirmation, quoted word for word from their message.",
    ),
});

export type SetExamScopeInput = z.infer<typeof setExamScopeInputSchema>;

/**
 * What the tools do with the Student's answers. Each returns the message
 * the model gets back; a refusal changes nothing.
 */
export type BriefToolActions = {
  saveBrief: (input: SaveBriefInput) => Promise<string>;
  addNote: (text: string) => Promise<string>;
  setExamScope: (input: SetExamScopeInput) => Promise<string>;
};

/** The model gets this when an action throws. */
const FAILED = "Not saved: storing it failed. Nothing changed.";

async function run(action: () => Promise<string>): Promise<string> {
  try {
    return await action();
  } catch (error) {
    console.error("A Brief tool failed:", error);
    return FAILED;
  }
}

export function briefTools(actions: BriefToolActions) {
  return {
    saveBrief: tool({
      description:
        "Store the Student's answers about the exam. Send only the fields the Student just answered or changed.",
      inputSchema: saveBriefInputSchema,
      execute: (input) => run(() => actions.saveBrief(input)),
    }),
    addNote: tool({
      description:
        "Store one new fact the Student said about the exam that the Brief does not hold yet, such as a teacher's hint, what changed this year, what they know or where they struggle. The date, goal, format, excluded Materials and old exams belong in saveBrief, and what the exam leaves out or stresses in setExamScope, not in a note. Pass the fact itself as a neutral paraphrase that keeps every concrete fact, in the Student's language, not a report of who said it. Never a note for what the Student doesn't know or skipped.",
      inputSchema: addNoteInputSchema,
      execute: ({ text }) => run(() => actions.addNote(text)),
    }),
    setExamScope: tool({
      description:
        "Store that the exam leaves out or stresses one Topic, once the Student has confirmed it in their own words. Only call it in the reply to their yes to a Topic you named: a Topic they bring up themselves is proposed by its name first, and stored after they confirm. Pass their words verbatim. scope null removes it.",
      inputSchema: setExamScopeInputSchema,
      execute: (input) => run(() => actions.setExamScope(input)),
    }),
  };
}
