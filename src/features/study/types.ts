import type {
  AttemptHelp,
  AttemptResult,
  Goal,
} from "@/features/study/domain/replay";
import type { OpenWrongIdea } from "@/features/study/domain/close";
import type { MockStatus } from "@/features/study/domain/mock-exam";
import type { Progress, TopicScope } from "@/features/study/domain/plan";
import type { ProblemSource } from "@/features/study/domain/exercises";
import type { RecallBand } from "@/features/study/domain/recall-band";
import type { TopicFacts } from "@/features/study/domain/topic-facts";

export type { AttemptHelp, AttemptResult };

export type ProblemFlag = "unclear" | "wrong" | "too_easy" | "off_topic";

/**
 * The facts code gives the AI on every reply in a Chat (#251), rebuilt for
 * each reply: the dates, this session, the ranking's proposal, every Topic,
 * the notes and, in a session that goes through a Mock exam, its tasks. It
 * goes in front of the newest Student message (`renderTutorContext`).
 */
export type TutorContext = {
  /** As YYYY-MM-DD. */
  today: string;
  /** As YYYY-MM-DD; null when the Brief has none. */
  examDate: string | null;
  /** From today to the exam date; null without one. */
  daysLeft: number | null;
  /** The Student's goal from the Brief; null until answered. */
  goal: Goal;
  /** Optional: replies stored before it have none. */
  language?: {
    /** An English name, such as German. */
    name: string;
    /** The Student's choice, the Materials' own, or English before any Material is parsed. */
    source: "chosen" | "materials" | "fallback";
  };
  session: SessionFacts;
  proposal: Proposal;
  /** The first 8 refreshes of the ranking. */
  practice: ContextKc[];
  /** Every Topic with KCs of its own, in Course order. */
  topics: ContextTopic[];
  /** Wrong ideas from earlier closes that no answer without help has corrected. */
  /** Absent on replies stored before #536. */
  openWrongIdeas?: Array<OpenWrongIdea & { kcName: string }>;
  notes: ContextNotes;
  /** The graded mock's tasks, most points lost first; null otherwise. */
  mock: ContextMockTask[] | null;
};

export type ContextKc = {
  id: string;
  name: string;
  band: RecallBand;
  /** 0 to 1; null untaught. */
  recallToday: number | null;
};

type SessionFacts = {
  minutes: number;
  /** When the session started, as an ISO time. */
  startedAt: string;
  /** The length the Student chose: 15, 30 or 45; null for Open. */
  plannedMinutes: number | null;
  /**
   * One entry per KC with an Attempt today, by its newest one: `shown` for
   * a `full` without help, otherwise `worked`.
   */
  checkedToday: Array<{
    id: string;
    name: string;
    state: "shown" | "worked";
  }>;
  /**
   * The session's Topic: that of the newest Question's first KC, else the
   * proposal's, with its KCs in map order; null without one.
   */
  topic: {
    id: string;
    name: string;
    kcs: Array<{ id: string; name: string }>;
  } | null;
  /** The session's newest Question while it is ungraded; null otherwise. */
  openQuestion: {
    prompt: string;
    kcs: Array<{ id: string; name: string }>;
    /** Its parts in order; empty for a Question without parts. */
    parts: Array<{
      position: number;
      prompt: string;
      /** The hints the Student pressed for it. */
      hints: number;
      /** Whether the Student pressed Show the solution for it. */
      solutionShown: boolean;
    }>;
    answered: boolean;
  } | null;
  /** Since the session's last graded Question; null without one. */
  minutesSinceGraded: number | null;
  /** The Reading sections this session's `showReading` calls opened. */
  readings: ReadingSectionView[];
};

/**
 * The head of the ranking: due Reviews and the next Topic or, in the final
 * stretch, the first items, as everything ranks together then.
 */
export type Proposal =
  | {
      finalStretch: false;
      /** The first 10 due Reviews. */
      reviews: ContextKc[];
      /** How many more are due. */
      moreReviews: number;
      topic: ProposedTopic | null;
    }
  | {
      finalStretch: true;
      items: Array<{
        kind: "review" | "topic" | "refresh";
        id: string;
        name: string;
      }>;
    };

export type ProposedTopic = {
  id: string;
  name: string;
  centralQuestion: string;
  /** In teaching order. */
  kcs: ContextKc[];
  anchors: ContextKc[];
  /** What its KCs assume from outside the Materials, by KC name. */
  assumes: Array<{ kc: string; name: string; description: string }>;
  readings: ReadingSectionView[];
  /** The unseen Problems that test any of its KCs. */
  unseenProblems: number;
  facts: TopicFacts;
};

type ContextTopic = {
  id: string;
  name: string;
  status: TopicScope["status"];
  learned: number;
  total: number;
};

type ContextNotes = {
  /** Of the proposed Topic and the Topics touched today. */
  topics: Array<{ topic: string; text: string }>;
  /** What the AI noted about the Student in this Course; "" without notes. */
  memory: string;
  /** The last 4,000 characters of the Brief's notes; null without notes. */
  briefNotes: string | null;
  /**
   * The notes of the Course's Materials (`materials.notes`), in Material
   * order, Materials without notes left out.
   */
  materialNotes: MaterialNoteEntry[];
  /** The latest earlier session with Attempts; null without one. */
  lastSession: {
    /** As YYYY-MM-DD. */
    date: string;
    topics: string[];
    /** KCs checked, and how many of them had an Attempt below `full`. */
    kcs: number;
    belowFull: number;
  } | null;
};

export type ContextMockTask = {
  prompt: string;
  answer: string | null;
  points: number;
  /** Null when grading failed. */
  awarded: number | null;
  reasons: string[];
  /** The Exercise or generated Problem it posed; null for neither. */
  problemId: string | null;
};

export type MaterialNoteEntry = {
  material: string;
  text: string;
};

/** An item of the ranking (`rankNext`) as the Today card shows it. */
export type NextItem = {
  /** A due KC, a Topic with untaught KCs, or a taught KC to refresh. */
  kind: "review" | "topic" | "refresh";
  /** The KC's id, or the Topic's. */
  id: string;
  name: string;
  /** The Topic's central question; null for a KC. */
  centralQuestion: string | null;
};

/** Where the Student stands on a Topic with KCs of its own. */
type TopicStudy = {
  /** Its KCs that are learned, of all of them. */
  learned: number;
  total: number;
  /** 0 to 1; null without weighted KCs. */
  readiness: number | null;
};

/**
 * Where a Course's study stands, derived on every read (`getStudyState`):
 * the ranking, the plan scope, Progress, Readiness and the latest graded
 * mock's score.
 */
export type StudyState = {
  hasMap: boolean;
  /** Whether the stored map has Topics; false before a build stored them. */
  hasTopics: boolean;
  examDate: string | null;
  /** The exam day and the 7 days before it. */
  finalStretch: boolean;
  /** What is worth doing next, best first. */
  ranking: NextItem[];
  /** Each stored Topic's place in the plan, in Course order. */
  scope: TopicScope[];
  /** By Topic id; only Topics with KCs of their own. */
  topics: Record<string, TopicStudy>;
  progress: Progress;
  readiness: CourseReadiness;
  /** The latest graded Mock exam's score, 0 to 100; null without one. */
  lastMockPercent: number | null;
  taught: boolean;
  /**
   * The length of the Student's newest session in the Course that has one,
   * which the Today card preselects; null without one.
   */
  lastMinutes: number | null;
};

export type SourceChunkView = {
  chunkId: string;
  material: string;
  /** Such as "p. 3" or "pp. 3–4". */
  pages: string;
  /** The Material at the chunk's pages, as the source pane opens it. */
  link: string;
  markdown: string;
};

/**
 * The Problem a Question poses, as `ask` returns it for the Chat to show in
 * place of the prompt.
 */
export type AskedProblem = {
  /** Markdown with LaTeX. */
  statement: string;
  /** An Exercise's page, such as "Sheet 2, p. 3"; null for a generated one. */
  page: { label: string; link: string } | null;
  /** The generated Problem, which the Student can flag; null for an Exercise. */
  generatedProblemId: string | null;
};

export type ProblemView = {
  id: string;
  /**
   * An Exercise of an old exam or another one, or a generated variant of an
   * Exercise or new Problem.
   */
  source: ProblemSource;
  name: string;
  /** 1 to 3. */
  difficulty: number;
  question: string;
  /**
   * The question's Material at its pages; null for a generated Problem.
   */
  link: string | null;
  kcs: Array<{ id: string; name: string }>;
  solution: {
    /** Where it comes from and how far it is checked. */
    status: string;
    /** Null when the Course has no solution for it. */
    markdown: string | null;
  };
};

/**
 * The field a part of a Question is answered in: a term or number, a few
 * sentences, or a choice between options.
 */
export type PartForm = "short" | "long" | "choice";

/** A part's grade: an Attempt's result, or none for a part left empty. */
export type PartResult = AttemptResult | "unanswered";

/** A part of a graded Question as `grade` returns it. */
export type GradedPart = {
  /** 1 to 6, in the card's order. */
  position: number;
  result: PartResult;
  /** One line on this part, at most 300 characters. */
  note: string;
  /** What a full answer holds, one to three points; absent for older parts. */
  expected?: string[];
};

/** The Student's answer to a part, as a Submit sends it. */
export type PartAnswer = {
  position: number;
  /** The field's text; empty when left empty. */
  text: string;
  /** The chosen option's index for a choice part; null for none. */
  choice: number | null;
};

/**
 * A KC of a graded Question as `grade` returns it: its stored result.
 */
export type GradedKc = {
  id: string;
  name: string;
  result: AttemptResult;
};

export type ReadingSectionView = {
  id: string;
  /** Its Material and pages, such as "Lecture 3, pp. 12–14". */
  label: string;
};

export type ReadingView = {
  label: string;
  /** Its chunks' Markdown, in reading order. */
  chunks: string[];
};

/**
 * A Study session as its close card shows it, computed as if it had ended
 * (`loadSessionSummary`).
 */
export type SessionSummary = {
  /**
   * Each KC checked in the session, in the order first checked, with its
   * latest result there and its next review.
   */
  kcs: Array<{
    id: string;
    name: string;
    result: AttemptResult;
    help: AttemptHelp;
    /** As YYYY-MM-DD; null without a card. */
    nextReview: string | null;
  }>;
  /** Whether the session has ended, by End session, rating or idling. */
  ended: boolean;
  /** 1 to 5; null until rated. */
  rating: number | null;
  ratingNote: string | null;
};

/**
 * A Topic as `getTopic` returns it. Read by KC ids alone, without a Topic,
 * it has only the KCs: the Topic's fields are null.
 */
export type TopicView = {
  id: string | null;
  name: string | null;
  centralQuestion: string | null;
  /** In teaching order. */
  kcs: Array<{
    id: string;
    name: string;
    description: string;
    band: RecallBand;
    /** 0 to 1; null untaught. */
    recallToday: number | null;
    /** What it assumes from outside the Materials. */
    assumes: Array<{ name: string; description: string }>;
    /** The KCs of the same Topic it builds on, by name. */
    buildsOn: string[];
    /** Up to 3, in reading order; none for a KC not asked for. */
    sources: SourceChunkView[];
  }>;
  anchors: Array<{ id: string; name: string; band: RecallBand }> | null;
  /** Later Topics that build on it and old-exam Exercises that test it. */
  buildingTopics: string[] | null;
  oldExamExercises: number | null;
  /** In order. */
  readingSections: ReadingSectionView[] | null;
};

export type MockExamView = {
  id: string;
  courseId: string;
  status: MockStatus;
  /** Why it failed; null unless failed. */
  failure: string | null;
  /** While assembling: the missing Problems it generates, and how many are done. */
  gaps: { total: number; done: number };
  /** The sum of its items' minutes; null until ready. */
  durationMinutes: number | null;
  itemCount: number;
  aids: string[];
  /** The name of the reserved exam it is; null for an ordinary mock. */
  finalExam: string | null;
  /** When its time is up, in progress; null otherwise. */
  deadline: string | null;
  /** The server's time when the page loaded, which the countdown runs from. */
  serverNow: string;
  /** Its tasks in order, once started; empty before. */
  tasks: MockTask[];
  grading: { done: number; total: number };
  /** Once graded: the score against the prediction; null before. */
  result: MockResult | null;
};

/** A graded Mock exam's score, over the tasks that could be graded. */
export type MockResult = {
  /** The share of points awarded, from 0 to 100; null when no task could be graded. */
  scorePercent: number | null;
  /** The share Readiness predicted, from 0 to 100. */
  predictedPercent: number;
  /** Points per Topic, in task order; "Other" for tasks without a Topic. */
  topics: Array<{ name: string; awarded: number; points: number }>;
  /**
   * The Course's graded questions answered with confidence 4, and how many
   * of them were right (every attempt full); null without one.
   */
  sure: { right: number; total: number } | null;
};

export type MockTask = {
  questionId: string;
  prompt: string;
  points: number;
  /** Null until saved. */
  answer: string | null;
  /** From 1 (unsure) to 4 (sure); null until given. */
  confidence: number | null;
  /**
   * Once grading finished with it: its points and steps, or `failed` when
   * it could not be graded; null before.
   */
  grade: MockTaskGrade | null;
};

type CourseReadiness = {
  /** Over every KC with a Priority, 0 to 1; null without Priorities. */
  course: number | null;
  /** Whether it is projected to an exam date still ahead. */
  onTheDay: boolean;
};

export type MockTaskGrade =
  | { status: "failed" }
  | {
      status: "graded";
      pointsAwarded: number;
      steps: Array<{ points: number; reason: string }>;
      /** The worst check of the final values; null without keys. */
      check: "match" | "mismatch" | "unchecked" | null;
    };
