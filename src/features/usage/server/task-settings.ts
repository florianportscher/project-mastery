import "server-only";
import {
  EFFORTS,
  type Effort,
  type TaskSettings,
} from "@/features/usage/types";
import type { StreamCall } from "@/features/usage/server/call-contents";
import {
  OPTIONAL_TASKS,
  type AiTask,
  type OptionalTask,
} from "@/lib/ai/models";
import { MODEL_PRICES } from "@/lib/ai/prices";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import type { AdminSupabase } from "@/lib/supabase/types";

const COLUMNS = "task, model_id, effort, instructions, enabled";

const isEffort = (value: string | null): value is Effort =>
  EFFORTS.some((effort) => effort === value);

/** A model without a price or an unknown effort counts as not set. */
const toSettings = (row: {
  model_id: string | null;
  effort: string | null;
  instructions: string | null;
  enabled: boolean | null;
}): TaskSettings => ({
  modelId:
    row.model_id && Object.hasOwn(MODEL_PRICES, row.model_id)
      ? row.model_id
      : null,
  effort: isEffort(row.effort) ? row.effort : null,
  instructions: row.instructions,
  enabled: row.enabled,
});

/** What the signed-in developer changed, by task. */
export async function getTaskSettings(): Promise<Record<string, TaskSettings>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_task_settings")
    .select(COLUMNS);
  if (error) failed("Loading the task settings", error);
  return Object.fromEntries(data.map((row) => [row.task, toSettings(row)]));
}

/** What the Student changed for a task, if they are a developer. */
async function ownSettings(
  admin: AdminSupabase,
  studentId: string,
  task: AiTask,
): Promise<TaskSettings | null> {
  const { data, error } = await admin
    .from("ai_task_settings")
    .select(`${COLUMNS}, profiles!inner(developer)`)
    .eq("owner", studentId)
    .eq("task", task)
    .eq("profiles.developer", true)
    .maybeSingle();
  if (error) failed("Loading the task's settings", error);
  return data && toSettings(data);
}

/** Whether an optional task runs for this Student. */
export async function isTaskOn(
  admin: AdminSupabase,
  studentId: string,
  task: OptionalTask,
): Promise<boolean> {
  const own = await ownSettings(admin, studentId, task);
  return own?.enabled ?? OPTIONAL_TASKS[task];
}

/**
 * `call` with what the Student changed for its task, if they are a developer.
 * Read before every call, so a change counts from the next one on, also in
 * the middle of a parse.
 */
export async function withOwnSettings(
  admin: AdminSupabase,
  studentId: string,
  task: AiTask,
  call: StreamCall,
): Promise<StreamCall> {
  const own = await ownSettings(admin, studentId, task);
  if (!own) return call;
  const { modelId, effort, instructions } = own;
  return {
    ...call,
    ...(modelId && { model: modelId }),
    ...(effort && { reasoning: effort }),
    ...(instructions && { instructions }),
  };
}
