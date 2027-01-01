import type {
  ChapterNote,
  ChapterPassage,
} from "@/features/tutoring/domain/chapter";
import type { ChapterGuide } from "@/features/tutoring/domain/chapter-guide";
import type { Plan } from "@/features/tutoring/domain/plan";
import type { Asked } from "@/features/tutoring/domain/relevance";
import type { TopicStep } from "@/features/tutoring/domain/session";

/** What the Student reads of a session, in order. */
export type ChatEntry = {
  /** `app` is the app itself, saying that something failed. */
  from: "student" | "tutor" | "app";
  text: string;
  /** When it was said; only in what is asked about a topic. */
  at?: string;
};

/** A conversation with the tutor. */
export type Conversation = { working: boolean; chat: ChatEntry[] };

export type PreparationState = {
  /** Whether there are topics, also while they are being updated. */
  hasTopics: boolean;
} &
  /**
   * `startsAt` is when it starts by itself, or null when it doesn't, or not
   * yet, because files are still coming (`isWaiting`).
   */
  (
    | { status: "none"; startsAt: string | null; isWaiting?: boolean }
    | { status: "running"; progress: string | null }
    | { status: "failed"; failure: string }
    /** With the reason when the last change of the topics didn't work. */
    | { status: "ready"; failure?: string }
  );

/** A topic as the Student sees it, without what the exam asks about it. */
export type TopicItem = {
  id: string;
  title: string;
  question: string;
  /** How often it is asked; null until the plan is confirmed. */
  asked: Asked | null;
  /**
   * How many topics directly build on it, and how often everything is asked
   * that does, also through others. Null when nothing does, and until the plan
   * is confirmed.
   */
  foundation: { topics: number; asked: Asked } | null;
  mode: string | null;
  /** How far the Student is; null for a topic they have not begun. */
  step: TopicStep | null;
  /** Whether a later file brought something to it since they began it. */
  hasNewMaterial: boolean;
};

/** A lecture with its topics, or one that is announced and has none yet. */
export type TopicSection = {
  id: string;
  title: string;
  /**
   * The Material it stands in, "deleted" when that is gone, or "announced"
   * when it isn't there yet.
   */
  file: { name: string } | "deleted" | "announced";
  /** Of an announced one, how often it is asked, like that of a topic. */
  asked: Asked | null;
  topics: TopicItem[];
};

export type PlanView = Pick<
  Plan,
  "examDate" | "hoursPerWeek" | "goal" | "confirmed"
> & {
  /** The titles of the old exams kept for the end. */
  kept: string[];
  /** The titles of the old exams and sheets that don't count. */
  notRelevant: string[];
  /** The groups of exercises, with their size and what they count. */
  exercises: Array<{ name: string; count: number; counts: string }>;
};

export type StudyState = {
  preparation: PreparationState;
  /** What changed in the Materials since the topics were made. */
  changes: {
    /** Names of Materials that are not in them yet. */
    added: string[];
    /** Names of Materials that are not in them because reading them failed. */
    unreadable: string[];
    /** Names of Materials in them that were deleted. */
    deleted: string[];
  };
  /** Whether the prepared Materials hold an old exam. */
  hasOldExam: boolean;
  /** Whether they hold a sheet of exercises. */
  hasSheet: boolean;
  /** In the order to learn them. */
  sections: TopicSection[];
  /** How many questions of relevant old exams nothing here teaches; 0 until
   * the plan is confirmed. */
  uncovered: number;
  /** The id of the topic to go on with, once the plan is confirmed. */
  nextTopicId: string | null;
  plan: PlanView | null;
  briefing: Conversation | null;
};

/** An answer that didn't solve its task, which stayed open. */
export type EarlierAnswer = {
  answer: string;
  verdict: "correct" | "wrong" | "unclear";
  feedback: string;
};

/** A task as the Student may see it. */
export type TaskView = {
  id: string;
  /** Before the chapter, the question to explain from memory, or after it. */
  kind: "try" | "explain" | "practise";
  text: string;
  source: string | null;
  answer: string | null;
  verdict: "correct" | "wrong" | "unclear" | null;
  feedback: string | null;
  /** Oldest first. */
  earlier: EarlierAnswer[];
  /** Whether the Student had help with it (`tasks.helped`). */
  helped: boolean;
  isGivenUp: boolean;
  /** Only of a task that was given up. */
  solution: string | null;
  /** The figures the task needs, shown under it. */
  figures: Figure[];
};

/** The pictures on a page of a Material that a task or a chapter shows. */
export type Figure = {
  document: string;
  page: number;
  materialId: string;
  pictures: Array<{
    description: string;
    box: { left: number; top: number; right: number; bottom: number };
  }>;
};

export type TopicState = {
  title: string;
  question: string;
  number: number;
  count: number;
  /** Whether the plan is confirmed. */
  canStart: boolean;
  step: TopicStep | null;
  working: boolean;
  /** What the tutor does now. */
  progress: string | null;
  failure: string | null;
  /** Every task of the topic, oldest first; the last one is what counts now. */
  tasks: TaskView[];
  /** What the Student asked about the topic. */
  questions: Conversation;
  chapter: {
    passages: ChapterPassage[];
    notes: ChapterNote[];
    figures: Figure[];
  } | null;
  /** What the plan of the chapter decided for explaining it from memory. */
  guide: ChapterGuide | null;
  /** The Materials that a chapter can link to, but for the closed pages. */
  documents: Array<{
    materialId: string;
    name: string;
    closedPages: Array<{ pageFrom: number; pageTo: number }>;
  }>;
  next: { id: string; title: string } | null;
  /** Pages that a later file brought to it since the Student began it. */
  newPages: Array<{
    materialId: string;
    name: string;
    page: number;
    pages: string;
  }>;
  /** Whether its pages are gone, and only what the Student did is left. */
  isGone: boolean;
};
