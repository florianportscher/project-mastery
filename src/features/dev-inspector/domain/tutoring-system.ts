import { MAX_CHECK_IMAGES, MAX_FIX_RUNS } from "@/features/chapters";
import type { Origin } from "@/features/dev-inspector/domain/prompt-parts";

/**
 * How tutoring works as built, in plain words: the steps of a session as
 * boxes, each with what it does, its rules, what goes wrong, what is stored
 * and where it differs from the blueprint. Each statement is checked against
 * the code; the fingerprint check (`evals/tutoring-check.ts`) says when that
 * code changed. The calls' prompts and settings are read live, not copied.
 */

/** A step of the session. */
export type BoxId = "chapter";

/** A tutoring call, by its trace name. */
export type TutoringCall = "chapter" | "check" | "fix";

/** Who does a step: code calculates, the AI writes or judges. */
type Doer = "code" | "ai";

export type Box = {
  title: string;
  by: Doer;
  /** What the step does, in one sentence. */
  line: string;
  /** How it works, in plain sentences. */
  plain: string[];
  rules: string[];
  failures: string[];
  /** What it stores, by table. */
  stored: string[];
  /** Where the code differs from the blueprint and the technical design. */
  differences: string[];
  calls: TutoringCall[];
};

/** A call as its live settings describe it. */
export type CallDescription = {
  name: TutoringCall;
  model: string;
  reasoning: string;
  tools: string[];
  instructions: string;
  /** The headings code writes into the prompt, with where their text comes from. */
  sections: Array<{ title: string; origin: Origin }>;
  /** The prompt as code builds it, from a small sample input. */
  samplePrompt: string;
  /** The answer's JSON schema; null for free text. */
  answerForm: unknown;
};

export const BOXES: Record<BoxId, Box> = {
  chapter: {
    title: "Chapter",
    by: "ai",
    line: "The AI writes a chapter for the step's KCs, checks it once and fixes what the check found.",
    plain: [
      "One call writes the chapter from the KCs, the pages of the Materials about them, the Exercises that test them and what is known about the Student.",
      "The Student reads it while it is written. Then a second call checks every claim that could be wrong against the pages, and a third corrects the paragraphs with mistakes.",
      "The Student can ask for the whole chapter again, shorter or in more detail.",
    ],
    rules: [
      "The text is stored while it is written, so the page shows it growing.",
      `The check sees the pages the chapter links as images, at most ${MAX_CHECK_IMAGES}; the other pages go as text.`,
      "Code adds what is broken in the form: a fold that isn't closed or has no bold question before it, a formula KaTeX can't read, a link or picture that doesn't exist, a drawing outside its code block, the label \"Answer\" in a chapter that isn't English.",
      "When neither the check nor code finds anything, the chapter is checked without a fix.",
      "The fix returns whole paragraphs, and code swaps only those. The text before stays, for the marks of what changed and for Undo.",
      `When the chapter changed during the fix, the fix runs again on the new version, at most ${MAX_FIX_RUNS} times in all.`,
      "Shorter or in more detail: the chapter call writes it again from the earlier version, which stays for Undo, and the check and fix follow.",
      "What is known about the Student: how they rated themselves or answered the quick questions, the question they asked, and the Brief's notes.",
      "The Materials come through the one reader, without excluded Materials and Reserved exams.",
    ],
    failures: [
      "The chapter call times out, answers nothing or meets the Daily limit: the chapter fails, and the page offers Try again.",
      "The check or the fix fails: the chapter stays readable as unchecked.",
      "The workflow can't start: the chapter fails.",
    ],
    stored: [
      "chapters: the text, the text before it, the version and the status (writing, checking, checked, unchecked, failed).",
      "chapter_kcs: the KCs the chapter teaches, in order.",
      "The check's mistakes are not stored; they only go to the fix.",
    ],
    differences: [
      `The design has one fix and no further round. The code runs the fix again, up to ${MAX_FIX_RUNS} times, when the chapter changed while it ran.`,
    ],
    calls: ["chapter", "check", "fix"],
  },
};
