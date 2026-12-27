"use server";

import "server-only";
import { getDailyUsage } from "@/features/usage/server/daily-limit";
import type { DailyUsage } from "@/features/usage/types";
import { requireUser } from "@/lib/auth/user";

export async function loadDailyUsage(): Promise<DailyUsage> {
  const user = await requireUser();
  return getDailyUsage(user.id);
}
