import "server-only";
import { createHash } from "node:crypto";
import { appCommit } from "@/lib/app-commit";
import { costUsd, type TokenUsage } from "@/lib/ai/cost";
import type { AiTask } from "@/lib/ai/models";
import { allRows } from "@/lib/supabase/all-rows";
import type { Json } from "@/lib/supabase/database.types";
import { FOREIGN_KEY_VIOLATION } from "@/lib/supabase/error-codes";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase, Supabase } from "@/lib/supabase/types";

type JsonObject = { [key: string]: Json | undefined };

/** The piece of work a call belongs to: for a parse, the Material. */
export type CallRun = { kind: "parse"; id: string };

export type StartedCall = {
  studentId: string;
  task: AiTask;
  /** The model that answers, as priced in MODEL_PRICES. */
  modelId: string;
  courseId?: string;
  run?: CallRun;
  effort?: string;
  instructions?: string;
  /** What the call costs at least, until its real usage is known. */
  estimate: TokenUsage;
  request: JsonObject;
};

export type FinishedCall = {
  usage: TokenUsage;
  /** True when `usage` is an estimate, as for an aborted call. */
  estimated?: boolean;
  gatewayCostUsd?: number;
  finishReason?: string;
  failure?: string;
  response: JsonObject;
};

const MAX_FAILURE_LENGTH = 2_000;

const usageColumns = (modelId: string, usage: TokenUsage) => ({
  input_tokens: usage.inputTokens,
  cached_input_tokens: usage.cachedInputTokens,
  output_tokens: usage.outputTokens,
  reasoning_tokens: usage.reasoningTokens,
  cost_usd: costUsd(modelId, usage),
});

/**
 * Records an AI call before it is made, priced from the price table with an
 * estimate, and gives its id for `recordCallEnd`. So a call whose process
 * dies still counts with its input, and the limits see the calls that are
 * running. Throws
 * when the model has no price or the insert fails: no call without a record.
 * Only the server writes records: a Student reads their own and can neither
 * add nor change one.
 */
export async function recordCallStart(
  admin: AdminSupabase,
  call: StartedCall,
): Promise<string> {
  const row = {
    owner: call.studentId,
    task: call.task,
    model_id: call.modelId,
    run_kind: call.run?.kind,
    run_id: call.run?.id,
    effort: call.effort,
    prompt_version: call.instructions && promptVersion(call.instructions),
    app_commit: appCommit(),
    estimated: true,
    ...usageColumns(call.modelId, call.estimate),
  };
  const insert = (courseId: string | undefined) =>
    admin
      .from("ai_usage")
      .insert({ ...row, course_id: courseId })
      .select("id")
      .single();
  let courseId = call.courseId;
  let started = await insert(courseId);
  if (started.error?.code === FOREIGN_KEY_VIOLATION && courseId) {
    // The Course was deleted meanwhile. The call still costs.
    courseId = undefined;
    started = await insert(courseId);
  }
  if (started.error) failed("Recording an AI call", started.error);
  const { id } = started.data;

  if (call.courseId === courseId) {
    const contents = await admin.from("ai_call_contents").insert({
      call_id: id,
      owner: call.studentId,
      course_id: courseId,
      material_id: call.run?.kind === "parse" ? call.run.id : undefined,
      request: call.request,
    });
    if (contents.error) contentsNotStored(contents.error);
  }
  return id;
}

/** Replaces a call's estimate with what it used, and adds its answer. */
export async function recordCallEnd(
  admin: AdminSupabase,
  callId: string,
  modelId: string,
  call: FinishedCall,
): Promise<void> {
  const { error } = await admin
    .from("ai_usage")
    .update({
      ...usageColumns(modelId, call.usage),
      estimated: call.estimated ?? false,
      gateway_cost_usd: call.gatewayCostUsd,
      finish_reason: call.finishReason,
      failure: call.failure?.slice(0, MAX_FAILURE_LENGTH) || undefined,
      finished_at: new Date().toISOString(),
    })
    .eq("id", callId);
  if (error) failed("Recording an AI call's usage", error);

  const contents = await admin
    .from("ai_call_contents")
    .update({ response: call.response })
    .eq("call_id", callId);
  if (contents.error) contentsNotStored(contents.error);
}

/** The Student's work goes on without the contents, unlike without the cost. */
function contentsNotStored(error: unknown) {
  console.error("Storing an AI call's contents failed:", error);
}

/** Tells two versions of a prompt apart, in the records of their calls. */
function promptVersion(instructions: string): string {
  return createHash("sha256").update(instructions).digest("hex").slice(0, 10);
}

/**
 * A Student's AI spend in US dollars, since a time or for one Course. The
 * Student id is always part of the query, since the admin client bypasses
 * Row Level Security. It reads every record, page by page: the API returns
 * at most 1000 rows per request.
 */
export async function spentUsd(
  supabase: Supabase,
  studentId: string,
  { since, courseId }: { since?: Date; courseId?: string },
): Promise<number> {
  const records = await allRows("Loading AI usage", (from, to) => {
    let query = supabase
      .from("ai_usage")
      .select("cost_usd")
      .eq("owner", studentId);
    if (since) query = query.gte("created_at", since.toISOString());
    if (courseId) query = query.eq("course_id", courseId);
    return query.order("created_at").order("id").range(from, to);
  });
  return records.reduce((sum, row) => sum + Number(row.cost_usd), 0);
}
