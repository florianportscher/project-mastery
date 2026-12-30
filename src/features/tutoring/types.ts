import type {
  ChapterNote,
  ChapterPassage,
} from "@/features/tutoring/domain/chapter";
import type { Plan } from "@/features/tutoring/domain/plan";
import type { TopicStep } from "@/features/tutoring/domain/session";

/** What the Student reads of a session, in order. */
export type ChatEntry = {
  /** `app` is the app itself, saying that something failed. */
  from: "student" | "tutor" | "app";
  text: string;
};

export type PreparationState =
  | { status: "none" }
  | { status: "running"; progress: string | null }
  | { status: "failed"; failure: string }
  | { status: "ready" };

/** A topic as the Student sees it, without what the exam asks about it. */
export type TopicItem = {
  id: string;
  title: string;
  question: string;
  weight: string;
  /** Percent of the old exams' points that test it; 0 if unknown. */
  examShare: number;
  /** False for a topic known only from tasks, such as a lecture to come. */
  hasMaterial: boolean;
  mode: string | null;
  /** How far the Student is; null for a topic they have not begun. */
  step: TopicStep | null;
};

export type PlanView = Pick<
  Plan,
  "examDate" | "hoursPerWeek" | "goal" | "confirmed"
> & {
  /** The names of the Materials kept for the end. */
  kept: string[];
};

export type StudyState = {
  preparation: PreparationState;
  /** Names of Materials read after the Course was prepared. */
  notIncluded: string[];
  /** Whether the prepared Materials hold an old exam. */
  hasOldExam: boolean;
  topics: TopicItem[];
  /** The id of the topic to go on with, once the plan is confirmed. */
  nextTopicId: string | null;
  plan: PlanView | null;
  briefing: { working: boolean; chat: ChatEntry[] } | null;
};

/** A task as the Student may see it. */
export type TaskView = {
  id: string;
  text: string;
  source: string | null;
  answer: string | null;
  verdict: "correct" | "wrong" | "unclear" | null;
  feedback: string | null;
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
  hasMaterial: boolean;
  step: TopicStep | null;
  working: boolean;
  /** What the tutor does now. */
  progress: string | null;
  failure: string | null;
  task: TaskView | null;
  chapter: {
    passages: ChapterPassage[];
    notes: ChapterNote[];
    figures: Figure[];
  } | null;
  /** The Materials that a chapter can link to. */
  documents: Array<{ materialId: string; name: string }>;
  next: { id: string; title: string } | null;
};
