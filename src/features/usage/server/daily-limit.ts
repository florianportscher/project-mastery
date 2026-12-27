import "server-only";
import {
  dailyLimitReset,
  utcDayStart,
} from "@/features/usage/domain/daily-limit";
import { getDailyLimitUsd } from "@/features/usage/server/daily-limit-env";
import { spentSinceUsd } from "@/features/usage/server/usage-store";
import type { DailyUsage } from "@/features/usage/types";
import { createClient } from "@/lib/supabase/server";
import type { Supabase } from "@/lib/supabase/types";

/**
 * Whether a Student has used up today's Daily limit: their AI spend since
 * 00:00 UTC against `AI_DAILY_LIMIT_USD`. Checked before every AI call; a
 * call that has started always finishes.
 */
export async function isDailyLimitReached(
  supabase: Supabase,
  studentId: string,
  now = new Date(),
): Promise<boolean> {
  const limitUsd = getDailyLimitUsd();
  if (limitUsd === undefined) return false;
  const spentUsd = await spentSinceUsd(supabase, studentId, utcDayStart(now));
  return spentUsd >= limitUsd;
}

/** A Student's spend today against the Daily limit, for Settings. */
export async function getDailyUsage(
  studentId: string,
  now = new Date(),
): Promise<DailyUsage> {
  const supabase = await createClient();
  return {
    spentUsd: await spentSinceUsd(supabase, studentId, utcDayStart(now)),
    limitUsd: getDailyLimitUsd(),
    resetsAt: dailyLimitReset(now).toISOString(),
  };
}
