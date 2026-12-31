import "server-only";
import { NoTranscriptGeneratedError, transcribe } from "ai";
import {
  appBudgetReason,
  dailyLimitReason,
} from "@/features/usage/domain/daily-limit";
import { reachedLimit } from "@/features/usage/server/daily-limit";
import { audioCostUsd } from "@/lib/ai/cost";
import { transcriptionCall } from "@/lib/ai/models";
import { isAppBudgetError, isDailyQuotaError } from "@/lib/ai/rate-limit";
import type { Json } from "@/lib/supabase/database.types";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/** Ten minutes of speech take about 15 seconds. */
const TIMEOUT_MS = 90_000;

/**
 * Writes down what the signed-in Student said, under their limits, and
 * records the call with its cost and the text, never the recording. An empty
 * text means that nobody spoke. Unlike every other call it is made while they
 * wait, so it works with their own client and what the database lets them
 * record (`record_dictation`).
 */
export async function meteredTranscription(
  supabase: Supabase,
  { studentId, courseId }: { studentId: string; courseId?: string },
  { audio, seconds }: { audio: Uint8Array; seconds: number },
): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
  const reason = await reachedLimit(supabase, studentId, courseId);
  if (reason) return { ok: false, reason };

  const settings = transcriptionCall();
  const startedAt = new Date().toISOString();
  const record = async (call: {
    cost_usd: number;
    response: { [key: string]: Json };
    gateway_cost_usd?: number;
    failure?: string;
  }) => {
    const { error } = await supabase.rpc("record_dictation", {
      model_id: settings.model,
      started_at: startedAt,
      course_id: courseId,
      // In the form of the other calls, so that the developer view shows it.
      request: {
        messages: [
          {
            role: "user",
            content: [
              {
                type: "file",
                mediaType: "audio/ogg",
                data: { bytes: audio.byteLength },
              },
              { type: "text", text: `${Math.round(seconds)} seconds` },
            ],
          },
        ],
      },
      ...call,
    });
    if (error) failed("Recording a dictation", error);
  };

  let result: { text: string; gatewayCost?: number };
  try {
    const { text, providerMetadata } = await transcribe({
      ...settings,
      audio,
      abortSignal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const cost = Number(providerMetadata.gateway?.cost);
    result = {
      text: text.trim(),
      ...(Number.isFinite(cost) && { gatewayCost: cost }),
    };
  } catch (error) {
    if (!NoTranscriptGeneratedError.isInstance(error)) {
      await record({ cost_usd: 0, response: {}, failure: String(error) });
      if (isDailyQuotaError(error)) {
        return { ok: false, reason: dailyLimitReason };
      }
      if (isAppBudgetError(error)) {
        return { ok: false, reason: appBudgetReason };
      }
      throw error;
    }
    // Silence is billed like speech.
    result = { text: "" };
  }
  await record({
    cost_usd: audioCostUsd(settings.model, seconds),
    gateway_cost_usd: result.gatewayCost,
    response: { steps: [{ content: [{ type: "text", text: result.text }] }] },
  });
  return { ok: true, text: result.text };
}
