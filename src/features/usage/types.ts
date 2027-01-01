/** What Settings shows of today's Daily limit: the amounts, in US dollars. */
export type DailyUsage = {
  /** Today's AI spend in US dollars, since 00:00 UTC. */
  spentUsd: number;
  /** The Daily limit in US dollars, or undefined for no limit. */
  limitUsd: number | undefined;
  /** When the Daily limit resets: the next 00:00 UTC, as an ISO timestamp. */
  resetsAt: string;
};

/** The efforts a call can ask of a model, from none to the most reasoning. */
export const EFFORTS = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const;

export type Effort = (typeof EFFORTS)[number];

/** What a developer changed for a task's calls; null is the app's default. */
export type TaskSettings = {
  modelId: string | null;
  effort: Effort | null;
  instructions: string | null;
  /** Whether an optional task runs. */
  enabled: boolean | null;
};
