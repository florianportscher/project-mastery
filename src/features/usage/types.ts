/** What Settings shows of today's Daily limit: the amounts, in US dollars. */
export type DailyUsage = {
  /** Today's AI spend in US dollars, since 00:00 UTC. */
  spentUsd: number;
  /** The Daily limit in US dollars, or undefined for no limit. */
  limitUsd: number | undefined;
  /** When the Daily limit resets: the next 00:00 UTC, as an ISO timestamp. */
  resetsAt: string;
};
