import type { StoredData } from "@/features/developer/domain/clearing";
import type {
  Attempt,
  CourseMap,
  MaterialTopics,
} from "@/features/tutoring/server";
import type { ConversationCall } from "@/lib/ai/conversations";
import type { RunStory, StepText } from "@/lib/run-story";
import type { Json } from "@/lib/supabase/database.types";

/** An AI call's record, without what it was sent and answered. */
export type CallRecord = {
  id: string;
  task: string;
  modelId: string;
  runId: string | null;
  courseId: string | null;
  effort: string | null;
  promptVersion: string | null;
  appCommit: string | null;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  /** Priced from our own table. */
  costUsd: number;
  /** What AI Gateway says it cost, or null when it said nothing. */
  gatewayCostUsd: number | null;
  /** Whether the tokens are an estimate. */
  estimated: boolean;
  finishReason: string | null;
  failure: string | null;
  startedAt: string;
  /** Null while it runs, and for good when its process died. */
  finishedAt: string | null;
};

export type EventRecord = {
  id: string;
  type: string;
  runId: string | null;
  courseId: string | null;
  data: Json;
  at: string;
};

/** A piece of work with its calls, such as the parse of a Material. */
export type RunSummary = {
  id: string;
  /** `parse`, `prepare` or `session`, as recorded. */
  kind: string;
  /** What it worked on, or null when that was deleted. */
  name: string | null;
  courseName: string | null;
  calls: CallRecord[];
  /** How often a Course was prepared; all of it is one run. */
  preparations: number;
  lastAt: string;
};

export type Overview = {
  calls: CallRecord[];
  /** The latest first. */
  runs: RunSummary[];
  /** The latest ones, the newest first. */
  events: EventRecord[];
  courseNames: Record<string, string>;
};

export type TimelineEntry =
  | { kind: "event"; at: string; event: EventRecord }
  | { kind: "call"; at: string; call: CallRecord };

/** Calls of which each was sent the earlier ones and something new. */
type RunConversation = {
  /** Their ids, the first call's first. */
  calls: string[];
  /** The tools that each of them asked for, one entry each time. */
  tools: Array<{ call: string; name: string }>;
};

export type Run = {
  id: string;
  kind: string;
  name: string | null;
  courseId: string | null;
  /** The Material it parsed, when it still exists. */
  materialId: string | null;
  /** What happened, the oldest first. */
  timeline: TimelineEntry[];
  /** Its steps explained, or null for a kind of run nobody explained yet. */
  story: RunStory | null;
  /** The calls the story names, by id, also those of earlier attempts. */
  calls: Record<string, CallRecord>;
  /** Which of them were one conversation, by the call each began with. */
  conversations: RunConversation[];
  /** The preparations of a Course, and which of them this is. */
  attempts: Attempt[];
  /** Whether the topics of the last preparation are stored and readable. */
  hasTopics: boolean;
  attempt: Attempt | null;
};

/** What a Course's last preparation made of its Materials. */
export type RunTopics = {
  runId: string;
  courseName: string | null;
  map: CourseMap;
  materials: MaterialTopics[];
};

export type CallDetail = {
  call: CallRecord;
  /** Null when its Material or Course was deleted, or storing it failed. */
  contents: { request: Json; response: Json | null } | null;
};

/** The calls of a conversation in order, each with what it was sent. */
export type Conversation = {
  calls: Array<CallDetail & Omit<ConversationCall, "id">>;
  /** What a call of its task is for. */
  text: StepText | null;
  /** What the numbers in it stand for: "topic 12" for that topic's title. */
  names: Record<string, string>;
};

/** A Course with what the app stored for it. */
export type CourseData = { id: string; name: string; stored: StoredData };

/** What the app uses for a task's calls when nothing was changed. */
export type TaskDefaults = {
  task: string;
  modelId: string;
  effort: string;
  instructions: string;
  /** Whether an optional task runs; null for one that always does. */
  enabled: boolean | null;
};
