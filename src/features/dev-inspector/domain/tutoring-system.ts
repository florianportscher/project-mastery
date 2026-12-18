import type { Origin } from "@/features/dev-inspector/domain/prompt-parts";
import type { PhaseKind } from "@/features/dev-inspector/domain/session-story";
import changeLines from "@/features/dev-inspector/domain/tutoring-changes.json";
import type { Need, Step } from "@/features/session";

/**
 * How tutoring works as built, in plain words: the steps of a session as
 * boxes, each with what it does, its rules, what goes wrong, what is stored
 * and where it differs from the blueprint. Each statement is checked against
 * the code; the fingerprint check (`evals/tutoring-check.ts`) says when that
 * code changed. The calls' prompts and settings are read live, not copied.
 */

/** A step of the session, or the work in the background below one. */
export type BoxId =
  | "plan"
  | "own"
  | "next"
  | "prepare"
  | "quick"
  | "chapter"
  | "ask"
  | "graph"
  | "task"
  | "tasks"
  | "levels";

/** A tutoring call, by its trace name. */
export type TutoringCall =
  | "chapter"
  | "check"
  | "fix"
  | "ask"
  | "graph"
  | "own-start"
  | "quick-questions"
  | "tasks"
  | "solve"
  | "feedback"
  | "help";

/** Every call the Harness view lists: tutoring's, and the Brief's reply. */
export type HarnessCall = TutoringCall | "brief-reply";

/** A part of the Harness view with code of its own to keep true. */
export type HarnessPart = "route" | "brief";

/** Who does a step: code calculates, the AI writes or judges. */
type Doer = "code" | "ai";

export type Box = {
  title: string;
  by: Doer;
  /** Work in the background, drawn below the step it prepares. */
  below?: BoxId;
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
  /** Examples code calculated, shown as a table. */
  table?: { head: string[]; rows: string[][] };
};

/** A call as its live settings describe it. */
export type CallDescription = {
  name: HarnessCall;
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

/** The box of each step the session can be at. */
const STEP_BOXES: Record<Step["kind"], BoxId> = {
  quick: "quick",
  task: "task",
  chapter: "chapter",
  preparing: "prepare",
  failed: "prepare",
  end: "next",
};

/** The box that fills each need of the preparation. */
const NEED_BOXES: Record<Need["kind"], BoxId> = {
  quick: "quick",
  chapter: "chapter",
  tasks: "tasks",
  own: "tasks",
};

/** The box of each phase of a session report; null for none. */
const PHASE_BOXES: Record<PhaseKind, BoxId | null> = {
  own: "own",
  quick: "quick",
  chapter: "chapter",
  prepare: "tasks",
  task: "task",
  graph: "graph",
  other: null,
  end: "next",
};

/** A change to a box, as `pnpm tutoring:confirm` writes it. */
export type BoxChange = {
  box: string;
  date: string;
  text: string;
  pr: number | null;
};

/** The change lines, as `pnpm tutoring:confirm` writes them. */
export const TUTORING_CHANGES: readonly BoxChange[] = changeLines;

/** How many changes "Recently changed" lists. */
const RECENT = 10;

/** The latest changes, newest first. */
export const recentChanges = (changes: readonly BoxChange[]): BoxChange[] =>
  changes.toSorted((a, b) => b.date.localeCompare(a.date)).slice(0, RECENT);

/** The box a phase of a session report belongs to; null for none. */
export const phaseBox = (kind: PhaseKind): BoxId | null => PHASE_BOXES[kind];

/**
 * A box's changes dated on or after the day a session started, newest
 * first: that session may have run before them.
 */
export const changesSince = (
  changes: readonly BoxChange[],
  box: BoxId,
  day: string,
): BoxChange[] =>
  changes
    .filter((change) => change.box === box && change.date >= day)
    .toSorted((a, b) => b.date.localeCompare(a.date));

/** What the session report says of a box: its steps, needs and phases. */
export function sessionNames(box: BoxId): string[] {
  const of = (record: Record<string, BoxId | null>, label: string) =>
    Object.entries(record)
      .filter(([, id]) => id === box)
      .map(([name]) => `${label} ${name}`);
  return [
    ...of(STEP_BOXES, "step"),
    ...of(NEED_BOXES, "need"),
    ...of(PHASE_BOXES, "report phase"),
  ];
}

/** The pull request a change line names. */
export const prUrl = (pr: number) =>
  `https://github.com/florianportscher/project-mastery/pull/${pr}`;
