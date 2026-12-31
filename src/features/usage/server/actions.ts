"use server";

import "server-only";
import { revalidatePath } from "next/cache";
import { taskSettingsSchema } from "@/features/usage/schemas";
import { getDailyUsage } from "@/features/usage/server/daily-limit";
import type { DailyUsage, TaskSettings } from "@/features/usage/types";
import { getUser, requireUser } from "@/lib/auth/user";
import { DEVELOPER_SETTINGS_PATH } from "@/lib/developer-paths";
import { INSUFFICIENT_PRIVILEGE } from "@/lib/supabase/error-codes";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import {
  parseActionInput,
  signedOut,
  type ActionResult,
} from "@/lib/validation/action";

export async function loadDailyUsage(): Promise<DailyUsage> {
  const user = await requireUser();
  return getDailyUsage(user.id);
}

/**
 * Stores what a developer wants for a task's calls of their own account, from
 * the next one on. The database refuses it without the developer flag.
 */
export async function saveTaskSettings(
  input: { task: string } & TaskSettings,
): Promise<ActionResult> {
  const user = await getUser();
  if (!user) return signedOut;
  const parsed = parseActionInput(taskSettingsSchema, input);
  if (!parsed.ok) {
    const [first] = Object.values(parsed.fieldErrors ?? {}).flat();
    return { ...parsed, message: first ?? parsed.message };
  }

  const { task, modelId, effort, instructions, enabled } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("ai_task_settings").upsert(
    {
      owner: user.id,
      task,
      model_id: modelId,
      effort,
      instructions,
      enabled,
    },
    { onConflict: "owner,task" },
  );
  if (error?.code === INSUFFICIENT_PRIVILEGE) {
    return { ok: false, message: "Only a developer can change this." };
  }
  if (error) failed("Saving the task settings", error);
  revalidatePath(DEVELOPER_SETTINGS_PATH);
  return { ok: true, data: undefined };
}
