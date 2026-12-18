import type { LevelChange } from "@/features/dev-inspector/domain/level-replay";

/** One step of the feedback, as stored. */
export type FeedbackLine = {
  /** Counted from 0; null for a Prerequisite used on the way. */
  step: number | null;
  kcId: string;
  judgement: string;
  reason: string;
  /** What the model found wrong in the step; absent in older sessions. */
  flaws?: Array<{ kind: string; what: string }>;
};

/** Help given in a task, as stored, oldest first. */
type HelpGiven = {
  kind: "hint" | "question" | "solution";
  question: string | null;
  reply: string;
  steps: number[];
};

export type SessionTask = {
  id: string;
  kind: string;
  earlier: boolean;
  statement: string;
  choices: string[] | null;
  correctChoice: number | null;
  steps: Array<{ kcId: string; shows: string; part?: string | null }> | null;
  solution: string | null;
  finalAnswers: Array<{ label: string; value: string }>;
  unsure: string | null;
  createdAt: string;
  kcIds: string[];
};

export type SessionAnswer = {
  id: string;
  taskId: string;
  choice: number | null;
  text: string | null;
  read: string | null;
  help: HelpGiven[];
  judgement: FeedbackLine[] | null;
  correction: string | null;
  correctedJudgement: FeedbackLine[] | null;
  createdAt: string;
};

type SessionResult = {
  id: string;
  answerId: string;
  kcId: string;
  verdict: string;
  disputed: boolean;
  mistake: string | null;
  /** How it moved the KC; null when it does not count. */
  change: LevelChange | null;
  createdAt: string;
};

/** A session as stored, with the KC names its page shows. */
export type SessionData = {
  session: {
    id: string;
    startedAt: string;
    finishedAt: string | null;
    selfRating: string | null;
    rating: number | null;
    ratingNote: string | null;
    question: string | null;
  };
  chapter: {
    id: string;
    status: string;
    version: number;
    text: string;
    question: string | null;
    reply: string | null;
    createdAt: string;
    updatedAt: string;
    kcIds: string[];
  } | null;
  /** In stored order. */
  tasks: SessionTask[];
  answers: SessionAnswer[];
  results: SessionResult[];
  kcNames: ReadonlyMap<string, string>;
};
