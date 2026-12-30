import "server-only";
import {
  streamText,
  type LanguageModelUsage,
  type StepResult,
  type ToolSet,
} from "ai";
import { RetryableError } from "workflow";
import {
  appBudgetReason,
  dailyLimitReason,
} from "@/features/usage/domain/daily-limit";
import {
  gatewayCostUsd,
  requestContents,
  responseContents,
  type StreamCall,
} from "@/features/usage/server/call-contents";
import { reachedLimit } from "@/features/usage/server/daily-limit";
import { withOwnSettings } from "@/features/usage/server/task-settings";
import {
  recordCallEnd,
  recordCallStart,
} from "@/features/usage/server/usage-store";
import {
  CALL_TIMEOUT_MS,
  CallTimeoutError,
  isTimeoutError,
} from "@/lib/ai/call-timeout";
import { estimatedUsage, tokenUsage, type SentFile } from "@/lib/ai/cost";
import type { AiTask } from "@/lib/ai/models";
import {
  gatewayRateLimitWaitMs,
  isAppBudgetError,
  isDailyQuotaError,
} from "@/lib/ai/rate-limit";
import type { Run } from "@/lib/run";
import type { AdminSupabase } from "@/lib/supabase/types";

/**
 * Attempts for a step that makes metered calls (`fn.maxRetries`). The
 * Gateway's per-minute rate limit costs one attempt for each wait, and a
 * step makes several calls; the Workflow default is 3.
 */
export const RATE_LIMITED_STEP_RETRIES = 30;

type MeteredScope = {
  studentId: string;
  task: AiTask;
  /** The Course the call is for, whose limit it counts against. */
  courseId?: string;
  run?: Run;
  /**
   * Turns any other error of the model call itself into the step's own, for
   * a step that reports a failed call differently. Without it, the error is
   * thrown as it is.
   */
  callFailed?: (error: unknown) => never;
};

/** A finished call, or the limit that stopped it, in words for the Student. */
type MeteredResult =
  | {
      ok: true;
      /** Its record in `ai_usage`. */
      callId: string;
      output: Promise<unknown>;
      /** The last step: its text, tool calls and messages to go on from. */
      reply: StepResult<ToolSet>;
    }
  | { ok: false; reason: string };

/**
 * One `streamText` call, with structured output or tools, that a workflow
 * makes for a Student, read to its end: checks their Daily limit and the Course's limit,
 * uses a developer's own settings for the task, and records the call with all
 * it sent, answered and cost. Not ok when a
 * limit is reached, or the provider's daily quota or the app's budget is used up, so each step
 * maps that to its own outcome. The result's `output` rejects, after the
 * usage is recorded, when the answer is no valid output. A call that takes
 * longer than its `timeout` (CALL_TIMEOUT_MS by default) throws a
 * `CallTimeoutError`, its usage estimated.
 *
 * It streams because the Gateway sends headers with the first tokens, so a
 * long answer does not hit Node's 5-minute headers timeout as `generateText`
 * can (docs/agents/notes/ai-sdk.md).
 */
export async function meteredStream(
  admin: AdminSupabase,
  scope: MeteredScope,
  taskCall: StreamCall,
): Promise<MeteredResult> {
  const { studentId, task, courseId, run } = scope;
  const reason = await reachedLimit(admin, studentId, courseId);
  if (reason) return { ok: false, reason };
  const call = await withOwnSettings(admin, studentId, task, taskCall);

  const sent = sentInput(call);
  const callId = await recordCallStart(admin, {
    studentId,
    task,
    modelId: call.model,
    courseId,
    run,
    effort: call.reasoning,
    instructions:
      typeof call.instructions === "string" ? call.instructions : undefined,
    estimate: estimatedUsage({ ...sent, output: "" }),
    request: await requestContents(call),
  });
  const received: Received = { text: "", reasoning: "" };
  /** The usage the provider reported, or an estimate when it did not. */
  const usage = () =>
    received.usage
      ? { usage: tokenUsage(received.usage) }
      : {
          usage: estimatedUsage({
            ...sent,
            output: received.reasoning + received.text,
          }),
          estimated: true,
        };
  let result: Awaited<ReturnType<typeof readToEnd>>;
  try {
    result = await readToEnd(call, received);
  } catch (error) {
    const timedOut = isTimeoutError(error);
    // A call the provider refused costs nothing. One that broke off is billed
    // for what it did until then.
    const answered = received.usage || received.reasoning || received.text;
    await recordCallEnd(admin, callId, call.model, {
      ...(timedOut || answered ? usage() : { usage: NO_USAGE }),
      failure: String(error),
      response: { text: received.text, reasoning: received.reasoning },
    });
    return failedCall(
      timedOut ? new CallTimeoutError(task) : error,
      scope.callFailed,
    );
  }
  // An answer that was cut off or breaks its schema is no failed call, but the
  // step reads it as one.
  const invalid = await result.output.then(
    () => undefined,
    (error: unknown) => String(error),
  );
  await recordCallEnd(admin, callId, call.model, {
    ...usage(),
    failure: invalid,
    gatewayCostUsd: gatewayCostUsd(result.steps),
    finishReason: result.steps.at(-1)?.finishReason,
    response: responseContents(result.steps),
  });
  return {
    ok: true,
    callId,
    output: result.output,
    reply: result.steps.at(-1)!,
  };
}

const NO_USAGE = {
  inputTokens: 0,
  cachedInputTokens: 0,
  outputTokens: 0,
  reasoningTokens: 0,
};

/** What has arrived of an answer, for a call that breaks off. */
type Received = {
  text: string;
  reasoning: string;
  /** Unset when the provider reported no tokens. */
  usage?: LanguageModelUsage;
};

/** Runs the call and waits for its end; throws the stream's first error. */
async function readToEnd(call: StreamCall, received: Received) {
  let streamError: unknown;
  const stream = streamText({
    timeout: { totalMs: CALL_TIMEOUT_MS },
    ...call,
    onChunk: ({ chunk }) => {
      if (chunk.type === "text-delta") received.text += chunk.text;
      if (chunk.type === "reasoning-delta") received.reasoning += chunk.text;
    },
    onError: ({ error }) => {
      streamError ??= error;
    },
  });
  const output = Promise.resolve(stream.output);
  output.catch(() => {});
  try {
    const usage = await stream.usage;
    if (usage.inputTokens !== undefined && usage.outputTokens !== undefined) {
      received.usage = usage;
    }
    const steps = await stream.steps;
    if (streamError) throw streamError;
    return { steps, output };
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
  return { input: texts.join("\n"), files };
}

/**
 * Not ok for a used-up daily quota of the provider or budget of the app. The Gateway's per-minute
 * rate limit is the step's retry after the wait it names, before any
 * `callFailed`, since no later attempt of the step is a failure of the call.
 * Otherwise the error.
 */
function failedCall(
  error: unknown,
  callFailed: MeteredScope["callFailed"],
): MeteredResult {
  if (isDailyQuotaError(error)) return { ok: false, reason: dailyLimitReason };
  if (isAppBudgetError(error)) return { ok: false, reason: appBudgetReason };
  const waitMs = gatewayRateLimitWaitMs(error);
  if (waitMs !== null) {
    throw new RetryableError(String(error), { retryAfter: waitMs });
  }
  if (callFailed) callFailed(error);
  throw error;
}
