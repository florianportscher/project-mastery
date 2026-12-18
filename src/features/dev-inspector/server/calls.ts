import "server-only";
import {
  readCall,
  type CallReading,
} from "@/features/dev-inspector/domain/call-reading";
import type { DevCall, DevCalls } from "@/features/dev-inspector/types";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import {
  getTracedCall,
  getTracedMediaUrl,
  listTracedCalls,
  type TracedCall,
  type TracedCallDetail,
} from "@/lib/tracing/observations";

/**
 * The parse and build calls traced for a Course (trace metadata
 * `courseId`), oldest first. Calls made before they carried it are not
 * found. Callers check access with `requireDeveloper` first.
 */
export async function getCourseCalls(courseId: string): Promise<DevCalls> {
  try {
    const traced = await listTracedCalls("courseId", courseId);
    return traced === null
      ? { status: "untraced" }
      : {
          status: "ok",
          calls: traced.calls.map(toDevCall),
          truncated: traced.truncated,
        };
  } catch (error) {
    console.error("Reading the Course's calls from Langfuse failed:", error);
    return { status: "error", message: String(error) };
  }
}

/** A call that belongs to a Course the signed-in developer can read, or null. */
async function readableCall(callId: string): Promise<TracedCallDetail | null> {
  const call = await getTracedCall(callId);
  const courseId = call?.metadata.courseId;
  if (!call || !courseId) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .select("id")
    .eq("id", courseId)
    .maybeSingle();
  if (error) failed("Reading the call's Course", error);
  return data ? call : null;
}

/**
 * One call with its input and output read, when it belongs to a Course the
 * signed-in developer can read; null for any other.
 */
export async function getCallReading(
  callId: string,
): Promise<CallReading | null> {
  const call = await readableCall(callId);
  return (
    call &&
    readCall({ ...toDevCall(call), input: call.input, output: call.output })
  );
}

/**
 * Links to the images a call was sent, by their id; null for a call the
 * signed-in developer can't read.
 */
export async function getCallImages(
  callId: string,
): Promise<Record<string, string> | null> {
  const reading = await getCallReading(callId);
  if (!reading) return null;
  const ids = [...new Set(reading.parts.flatMap((part) => part.images))];
  return Object.fromEntries(
    await Promise.all(
      ids.map(async (id) => [id, await getTracedMediaUrl(id)] as const),
    ),
  );
}

export function toDevCall(call: TracedCall): DevCall {
  const { metadata } = call;
  return {
    id: call.id,
    name: call.name,
    model: call.model,
    startTime: call.startTime,
    endTime: call.endTime,
    level: call.level,
    statusMessage: call.statusMessage,
    inputTokens: call.inputTokens,
    cachedTokens: call.cachedTokens,
    outputTokens: call.outputTokens,
    reasoningTokens: call.reasoningTokens,
    cost: call.cost,
    inputCost: call.inputCost,
    outputCost: call.outputCost,
    materialId: metadata.materialId ?? null,
    unitKey: metadata.unitKey ?? null,
    refs: ["sessionId", "chapterId", "taskId"].flatMap((key) =>
      metadata[key] ? [metadata[key]] : [],
    ),
    inSession: "attributes.langfuse.session.id" in metadata,
  };
}
