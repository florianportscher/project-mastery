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
 * record. The cost is known from the recording's length and is stored before
 * the call, so calls at the same time see each other's, and it stays if the
 * call fails: nobody can take back what they used.
 */
export async function meteredTranscription(
  supabase: Supabase,
  { studentId, courseId }: { studentId: string; courseId?: string },
  { audio, seconds }: { audio: Uint8Array; seconds: number },
): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
  const reason = await reachedLimit(supabase, studentId, courseId);
  if (reason) return { ok: false, reason };

  const settings = transcriptionCall();
  const begun = await supabase.rpc("begin_dictation", {
    model_id: settings.model,
    cost_usd: audioCostUsd(settings.model, seconds),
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
  });
  if (begun.error) failed("Recording a dictation", begun.error);
  const finish = async (result: {
    response: { [key: string]: Json };
    gateway_cost_usd?: number;
    failure?: string;
  }) => {
    const { error } = await supabase.rpc("finish_dictation", {
      call_id: begun.data,
      ...result,
    });
    // Its cost is stored, and the Student gets their words.
    if (error) console.error("Recording a dictation's text failed:", error);
  };

  let text = "";
  let gatewayCost: number | undefined;
  try {
    const result = await transcribe({
      ...settings,
      audio,
      abortSignal: AbortSignal.timeout(TIMEOUT_MS),
    });
    text = result.text.trim();
    const cost = Number(result.providerMetadata.gateway?.cost);
    if (Number.isFinite(cost)) gatewayCost = cost;
  } catch (error) {
    // Silence is an answer too.
    if (!NoTranscriptGeneratedError.isInstance(error)) {
      await finish({ response: {}, failure: String(error) });
      if (isDailyQuotaError(error)) {
        return { ok: false, reason: dailyLimitReason };
      }
      if (isAppBudgetError(error)) {
        return { ok: false, reason: appBudgetReason };
      }
      throw error;
    }
  }
  await finish({
    gateway_cost_usd: gatewayCost,
    response: { steps: [{ content: [{ type: "text", text }] }] },
  });
  return { ok: true, text };
}
