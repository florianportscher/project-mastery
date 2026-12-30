/** Why a parse stopped when the Daily limit or provider quota ran out. */
export const dailyLimitReason = "Daily limit reached";

/** Why a parse stopped when the Course has cost as much as it may. */
export const courseLimitReason = "This course has reached its AI cost limit";

/** Why work stopped when AI Gateway refuses to spend more of the app's money. */
export const appBudgetReason =
  "The app's AI budget is used up. Try again once it is raised.";

/** How much of the Daily limit is left, in whole percent rounded down. */
export function dailyLimitPercentLeft(
  spentUsd: number,
  limitUsd: number,
): number {
  if (limitUsd <= 0) return 0;
  return Math.floor(Math.max(0, 1 - spentUsd / limitUsd) * 100);
}

/** Start of the current Daily limit window: 00:00 UTC of `now`'s day. */
export function utcDayStart(now: Date): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

/** When the Daily limit resets: the next 00:00 UTC after `now`. */
export function dailyLimitReset(now: Date): Date {
  const start = utcDayStart(now);
  return new Date(
    Date.UTC(
      start.getUTCFullYear(),
      start.getUTCMonth(),
      start.getUTCDate() + 1,
    ),
  );
}
