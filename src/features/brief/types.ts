import type { UIMessage } from "ai";

/** The fixed fields of a Brief, each null until the Student has answered it. */
export type BriefFields = {
  /** The exam's date, as `YYYY-MM-DD`. */
  examDate: string | null;
  goal: "pass" | "good_grade" | "master_everything" | null;
  openBook: boolean | null;
  formulaSheet: boolean | null;
  calculator: boolean | null;
  /** How similar the exam will be to the old exams; null for "don't know". */
  similarity: "same" | "similar" | "rough" | null;
  /** The share of the exam, 1 to 100 percent, the goal needs; null for "don't know". */
  goalShare: number | null;
  /**
   * Whether the Student answered the scope step: the excluded Materials, the
   * old exams and the exam scope.
   */
  scopeConfirmed: boolean;
};

type BriefMessageMetadata = {
  modelId?: string;
};

/** The reply tells the page it waits: `busy` is a transient data part. */
type BriefDataParts = { busy: Record<string, never> };

export type BriefUIMessage = UIMessage<BriefMessageMetadata, BriefDataParts>;

/** What the study plan reads of a Brief; each null until answered. */
export type ExamFacts = Pick<BriefFields, "examDate" | "goal">;

export type BriefWithMessages = {
  courseId: string;
  messages: BriefUIMessage[];
  fields: BriefFields;
  /** Markdown the AI keeps about the exam; null when empty. */
  notes: string | null;
  /** When the notes last changed, as an ISO timestamp. */
  notesUpdatedAt: string | null;
  /** The Materials the exam excludes, oldest first, with their chunk page. */
  excludedMaterials: Array<{ id: string; name: string; href: string }>;
  /** The exams the build found, in Course order, with the Student's answers. */
  foundExams: Array<{
    id: string;
    name: string;
    /** The answer: an old exam or not; null before they answered. */
    old: boolean | null;
    reserved: boolean;
    /** Whether a submitted Mock exam sat it. */
    taken: boolean;
  }>;
  /** The exam scopes, each with its Topic's name. */
  examScopes: Array<{
    name: string;
    scope: "excluded" | "emphasized";
    words: string;
  }>;
  /**
   * The Student's answer to the reservation question: the reserved old
   * exams in order, each marked when a submitted Mock exam took it, or
   * "none"; null before they answered.
   */
  reservedExams: Array<{ name: string; taken: boolean }> | "none" | null;
};
