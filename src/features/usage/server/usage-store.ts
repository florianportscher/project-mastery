import "server-only";
import { costUsd, type TokenUsage } from "@/lib/ai/cost";
import type { AiTask } from "@/lib/ai/models";
import { allRows } from "@/lib/supabase/all-rows";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase, Supabase } from "@/lib/supabase/types";

export type AiUsageRecord = {
  task: AiTask;
  /** The model that answered, as priced in MODEL_PRICES. */
  modelId: string;
  usage: TokenUsage;
  /** True when `usage` is an estimate, as for an aborted call. */
  estimated?: boolean;
};

/**
 * Records one AI call made for a Student, priced from the price table.
 * Throws when the model has no price or the insert fails, so the Daily limit
 * never misses a call. Only the server writes records: a Student reads their
 * own and can neither add nor change one.
 */
export async function recordAiUsage(
  admin: AdminSupabase,
  studentId: string,
  { task, modelId, usage, estimated = false }: AiUsageRecord,
): Promise<void> {
  const { error } = await admin.from("ai_usage").insert({
    owner: studentId,
    task,
    model_id: modelId,
    input_tokens: usage.inputTokens,
    cached_input_tokens: usage.cachedInputTokens,
    output_tokens: usage.outputTokens,
    cost_usd: costUsd(modelId, usage),
    estimated,
  });
  if (error) failed("Recording AI usage", error);
}

/**
 * A Student's AI spend in US dollars since `since`. The Student id is always
 * part of the query, since the admin client bypasses Row Level Security. It
 * reads every record, page by page: the API returns at most 1000 rows per
 * request.
 */
export async function spentSinceUsd(
  supabase: Supabase,
  studentId: string,
  since: Date,
): Promise<number> {
  const records = await allRows("Loading AI usage", (from, to) =>
    supabase
      .from("ai_usage")
      .select("cost_usd")
      .eq("owner", studentId)
      .gte("created_at", since.toISOString())
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  return records.reduce((sum, row) => sum + Number(row.cost_usd), 0);
}
