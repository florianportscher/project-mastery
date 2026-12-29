import "server-only";
import { streamText } from "ai";
import { RetryableError } from "workflow";
import { isDailyLimitReached } from "@/features/usage/server/daily-limit";
import { recordAiUsage } from "@/features/usage/server/usage-store";
import {
  CALL_TIMEOUT_MS,
  CallTimeoutError,
  isTimeoutError,
} from "@/lib/ai/call-timeout";
import { estimatedUsage, tokenUsage, type SentFile } from "@/lib/ai/cost";
import type { AiTask } from "@/lib/ai/models";
import { gatewayRateLimitWaitMs, isDailyQuotaError } from "@/lib/ai/rate-limit";
import type { AdminSupabase } from "@/lib/supabase/types";
import { withTraceAttributes } from "@/lib/tracing";

/**
 * Attempts for a step that makes metered calls (`fn.maxRetries`). The
 * Gateway's per-minute rate limit costs one attempt for each wait, and a
 * step makes several calls; the Workflow default is 3.
 */
export const RATE_LIMITED_STEP_RETRIES = 30;

type MeteredScope = {
  studentId: string;
  task: AiTask;
  traceName: string;
  /** Trace metadata to find the call by, such as its `courseId`. */
  metadata?: Record<string, string>;
  /**
   * Turns any other error of the model call itself into the step's own, for
   * a step that reports a failed call differently. Without it, the error is
   * thrown as it is.
   */
  callFailed?: (error: unknown) => never;
};

type StreamCall = Parameters<typeof streamText>[0] & { model: string };

/**
 * One `streamText` call with structured output that a workflow makes for a
 * Student, read to its end: checks their Daily limit, runs the traced call
 * and records its usage. Null when the Daily limit is reached or the
 * provider's daily quota is used up, so each step maps that to its own
 * outcome. The result's `output` rejects, after the usage is recorded, when
 * the answer is no valid output. A call that takes longer than its `timeout`
 * (CALL_TIMEOUT_MS by default) throws a `CallTimeoutError`, its usage
 * estimated.
 *
 * It streams because the Gateway sends headers with the first tokens, so a
 * long answer does not hit Node's 5-minute headers timeout as `generateText`
 * can (docs/agents/notes/ai-sdk.md).
 */
export async function meteredStream(
  admin: AdminSupabase,
  scope: MeteredScope,
  call: StreamCall,
): Promise<{ readonly output: Promise<unknown> } | null> {
  const { studentId, task, traceName, metadata } = scope;
  if (await isDailyLimitReached(admin, studentId)) return null;

  const result = await withTraceAttributes(
    { userId: studentId, traceName, metadata },
    () => readToEnd(call),
  ).catch(async (error: unknown) => {
    if (!isTimeoutError(error)) return quotaAsNull(error, scope.callFailed);
    await recordAiUsage(admin, studentId, {
      task,
      modelId: call.model,
      usage: estimatedUsage(sentInput(call)),
      estimated: true,
    });
    return quotaAsNull(new CallTimeoutError(traceName), scope.callFailed);
  });
  if (!result) return null;
  await recordAiUsage(admin, studentId, {
    task,
    modelId: call.model,
    usage: tokenUsage(result.usage),
  });
  return { output: result.output };
}

/** Runs the call and waits for its end; throws the stream's first error. */
async function readToEnd(call: StreamCall) {
  let streamError: unknown;
  const stream = streamText({
    timeout: { totalMs: CALL_TIMEOUT_MS },
    ...call,
    onError: ({ error }) => {
      streamError ??= error;
    },
  });
  const output = Promise.resolve(stream.output);
  output.catch(() => {});
  try {
    const usage = await stream.usage;
    await stream.finalStep;
    if (streamError) throw streamError;
    return { usage, output };
  } catch (error) {
    throw streamError ?? error;
  }
}

/** What a call sends, as far as an estimate of its tokens needs it. */
type SentCall = {
  model: string;
  instructions?: unknown;
  system?: unknown;
  prompt?: unknown;
  messages?: unknown;
};

function sentInput(call: SentCall): {
  input: string;
  output: string;
  files: SentFile[];
} {
  const texts: string[] = [];
  const files: SentFile[] = [];
  const visit = (value: unknown) => {
    if (typeof value === "string") {
      texts.push(value);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== "object") return;
    const part = value as Record<string, unknown>;
    if (part.type === "file" || part.type === "image") {
      const data = part.data ?? part.image;
      files.push({
        mediaType: String(part.mediaType ?? "image/jpeg"),
        sizeBytes:
          data instanceof Uint8Array
            ? data.byteLength
            : String(data ?? "").length,
      });
      return;
    }
    visit(part.text ?? part.content);
  };
  visit([call.instructions, call.system, call.prompt, call.messages]);
  return { input: texts.join("\n"), output: "", files };
}

/**
 * Null for a used-up daily quota of the provider. The Gateway's per-minute
 * rate limit is the step's retry after the wait it names, before any
 * `callFailed`, since no later attempt of the step is a failure of the call.
 * Otherwise the error.
 */
function quotaAsNull(
  error: unknown,
  callFailed: MeteredScope["callFailed"],
): null {
  if (isDailyQuotaError(error)) return null;
  const waitMs = gatewayRateLimitWaitMs(error);
  if (waitMs !== null) {
    throw new RetryableError(String(error), { retryAfter: waitMs });
  }
  if (callFailed) callFailed(error);
  throw error;
}
