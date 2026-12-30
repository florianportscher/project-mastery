import type { Plan } from "@/features/tutoring/domain/plan";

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
  plan: PlanView | null;
  briefing: { working: boolean; chat: ChatEntry[] } | null;
};
