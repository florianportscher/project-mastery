import "server-only";
import { batchCallSettings } from "@/features/ingestion/server";
import type { TaskDefaults } from "@/features/developer/types";
import { AI_TASKS, type AiTask } from "@/lib/ai/models";

/** The settings each task's calls are made with. A new task adds its own. */
const CALL_SETTINGS: Record<
  AiTask,
  () => { model: string; reasoning: string; instructions: string }
> = {
  ingest: batchCallSettings,
};

/** What the app uses for each task when a developer changed nothing. */
export function getTaskDefaults(): TaskDefaults[] {
  return (Object.keys(AI_TASKS) as AiTask[]).map((task) => {
    const { model, reasoning, instructions } = CALL_SETTINGS[task]();
    return { task, modelId: model, effort: reasoning, instructions };
  });
}
