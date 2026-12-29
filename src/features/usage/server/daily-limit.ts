import "server-only";
import {
  courseLimitReason,
  dailyLimitReason,
  dailyLimitReset,
  utcDayStart,
} from "@/features/usage/domain/daily-limit";
import {
  getCourseLimitUsd,
  getDailyLimitUsd,
} from "@/features/usage/server/limits-env";
import { spentUsd } from "@/features/usage/server/usage-store";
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
  const spent = await spentUsd(supabase, studentId, {
    since: utcDayStart(now),
  });
  return spent >= limitUsd;
}

/**
 * Why no AI call may be made for the Student now, in words for them: the
 * Daily limit, or the Course limit when the call is for a Course. Null when
 * one may.
 */
export async function reachedLimit(
  supabase: Supabase,
  studentId: string,
  courseId: string | undefined,
): Promise<string | null> {
  if (await isDailyLimitReached(supabase, studentId)) return dailyLimitReason;
  if (courseId === undefined) return null;
  const spent = await spentUsd(supabase, studentId, { courseId });
  return spent >= getCourseLimitUsd() ? courseLimitReason : null;
}

/** A Student's spend today against the Daily limit, for Settings. */
export async function getDailyUsage(
  studentId: string,
  now = new Date(),
): Promise<DailyUsage> {
  const supabase = await createClient();
  return {
    spentUsd: await spentUsd(supabase, studentId, {
      since: utcDayStart(now),
    }),
    limitUsd: getDailyLimitUsd(),
    resetsAt: dailyLimitReset(now).toISOString(),
  };
}
