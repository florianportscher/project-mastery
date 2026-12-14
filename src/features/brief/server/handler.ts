import "server-only";
import {
  consumeStream,
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  isToolUIPart,
  streamText,
  toUIMessageStream,
  validateUIMessages,
  type InferUIMessageChunk,
  type LanguageModelUsage,
  type ToolSet,
} from "ai";
import { after } from "next/server";
import { briefReplySettings } from "@/features/brief/ai/reply";
import { briefTools } from "@/features/brief/ai/tools";
import { replyMessageId } from "@/features/brief/domain/opening";
import { briefToolActions } from "@/features/brief/server/brief-tools";
import {
  briefMessageMetadataSchema,
  briefNotFoundMessage,
  briefRequestSchema,
} from "@/features/brief/schemas";
import {
  ensureBrief,
  loadContext,
  loadMessages,
  saveMessage,
} from "@/features/brief/server/brief-store";
import type { BriefUIMessage } from "@/features/brief/types";
import { courseMapPath } from "@/features/knowledge-map/server";
import { dailyLimitRefusal, recordReplyUsage } from "@/features/usage/server";
import { textOnlyStep } from "@/lib/ai/models";
import { gatewayRateLimitWaitMs } from "@/lib/ai/rate-limit";
import { historyForModel } from "@/features/brief/domain/history";
import {
  messageText,
  parseRequest,
  refuse,
  replyErrorMessage,
} from "@/lib/ai/reply";
import { getUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";
import type { Supabase } from "@/lib/supabase/types";
import { flushTraces, withTraceAttributes } from "@/lib/tracing";

/**
 * Handles a Student's message in a Course's Brief and streams the AI's reply,
 * with the reply pieces in `lib/ai/reply.ts`. The stages, in order:
 *
 * 1. require the signed-in Student
 * 2. validate the request: the message and a Course the Student owns
 * 3. refuse at the Daily limit, before any model call
 * 4. create the Brief if needed, then store the Student's message
 * 5. stream the reply from the full stored history, with the stored answers
 *    and the Course's Materials in the instructions; the tools store what
 *    the Student answers
 * 6. on end, record the call's usage and store the reply, unless the
 *    Student has written since or the message already has a reply
 *
 * Refusals are plain-text responses, which `useChat` shows as the error
 * message.
 */
export async function handleBriefRequest(request: Request): Promise<Response> {
  const user = await getUser();
  if (!user) return refuse(401, "Sign in to tell the AI about your exam.");
  const response = await respondInBrief({
    request,
    supabase: await createClient(),
    userId: user.id,
  });
  after(flushTraces);
  return response;
}

/**
 * `handleBriefRequest` from stage 2 on, as the Student whose session client
 * `supabase` is. Smoke checks call it with a client they signed in.
 */
export async function respondInBrief({
  request,
  supabase,
  userId,
}: {
  request: Request;
  supabase: Supabase;
  userId: string;
}): Promise<Response> {
  const parsed = await parseRequest(request, briefRequestSchema);
  if ("refusal" in parsed) return parsed.refusal;
  const { courseId, message } = parsed.data;

  const limitRefusal = await dailyLimitRefusal(supabase);
  if (limitRefusal) return limitRefusal;

  if (!(await ensureBrief(supabase, courseId))) {
    return refuse(404, briefNotFoundMessage);
  }

  const history = await addStudentMessage(supabase, courseId, message);
  if (!history) return refuse(409, "This message was already sent.");

  return streamReply({
    request,
    supabase,
    courseId,
    userId,
    history,
    replyId: replyMessageId(message.id),
  });
}

/**
 * The most model calls one reply may take: a tool step per kind of answer
 * (saveBrief, addNote, setExamScope), a retry after a malformed call, and
 * the text.
 */
const MAX_STEPS = 5;

/**
 * Stores the Student's message and returns the history to answer, which ends
 * with it. When the message is already the last one stored, as when retrying
 * a failed reply, it is answered as stored. Returns null if the id is taken
 * by an earlier message or someone else's.
 */
async function addStudentMessage(
  supabase: Supabase,
  courseId: string,
  message: BriefUIMessage,
): Promise<BriefUIMessage[] | null> {
  const stored = await loadMessages(supabase, courseId);
  if (stored.at(-1)?.id === message.id) return stored;

  if (!(await saveMessage(supabase, courseId, message))) return null;
  return [...stored, message];
}

async function streamReply({
  request,
  supabase,
  courseId,
  userId,
  history,
  replyId,
}: {
  request: Request;
  supabase: Supabase;
  courseId: string;
  userId: string;
  history: BriefUIMessage[];
  replyId: string;
}) {
  const messages = await validateUIMessages<BriefUIMessage>({
    messages: history,
    metadataSchema: briefMessageMetadataSchema,
  });
  const context = await loadContext(supabase, courseId);
  if (!context) return refuse(404, briefNotFoundMessage);
  const settings = briefReplySettings(context, courseMapPath(courseId));
  const modelId = settings.model;
  const started = Date.now();

  /** One model call and its reply stream, and what the wait logic needs of it. */
  const openAttempt = async () => {
    // What the provider reports when the call completes. A stopped or failed
    // call reports none.
    let reportedUsage: LanguageModelUsage | undefined;
    // How long the Gateway asked to wait, when the call met its rate limit.
    let rateLimitWaitMs: number | null = null;
    // Set when the reply waits and asks again: this attempt stores nothing.
    const attempt = { retrying: false };
    const result = withTraceAttributes(
      { userId, sessionId: courseId, traceName: "brief-reply" },
      async () =>
        streamText({
          ...settings,
          messages: await convertToModelMessages(historyForModel(messages)),
          tools: briefTools(
            briefToolActions(supabase, courseId, context, messages),
          ),
          stopWhen: isStepCount(MAX_STEPS),
          // The last step writes text, so every reply answers the Student,
          // where the model lets a step be text-only.
          prepareStep: ({ steps }) =>
            steps.length === MAX_STEPS - 1
              ? textOnlyStep(settings.model)
              : undefined,
          // A disconnect, such as a closed tab, aborts generation.
          abortSignal: request.signal,
          onError: ({ error }) => {
            rateLimitWaitMs = gatewayRateLimitWaitMs(error);
            console.error("Brief reply failed:", error);
          },
          onEnd: ({ totalUsage }) => {
            reportedUsage = totalUsage;
          },
        }),
    );

    const uiStream = toUIMessageStream<ToolSet, BriefUIMessage>({
      stream: (await result).stream,
      originalMessages: messages,
      generateMessageId: () => replyId,
      messageMetadata: ({ part }) =>
        part.type === "start" || part.type === "finish-step"
          ? { modelId }
          : undefined,
      onError: replyErrorMessage,
      // Runs before the response ends, so the client sees the recorded usage
      // once the reply has finished.
      onEnd: async ({ responseMessage, isAborted, isCancelled, outcome }) => {
        if (attempt.retrying) return;
        const stopped = isAborted || isCancelled === true;
        const text = messageText(responseMessage.parts);
        await recordReplyUsage(supabase, {
          task: "brief",
          modelId,
          reported: reportedUsage,
          input: [
            settings.instructions,
            ...messages.map(({ parts }) => messageText(parts)),
          ].join("\n"),
          output: text,
        });

        // A reply cut off by a disconnect or a step's time limit is
        // dropped: the Brief has no Stop.
        // A reply that only called tools is stored, so the conversation
        // keeps the answers it saved and never has two Student turns in a
        // row.
        const empty = text === "" && !responseMessage.parts.some(isToolUIPart);
        if (outcome.status === "failed" || stopped || empty) return;
        try {
          // A reply is stored only right after the message it answers: a
          // late one, after the Student wrote again, would answer the wrong
          // message. Its id makes a second reply to one message a no-op.
          const latest = (await loadMessages(supabase, courseId)).at(-1);
          if (latest?.id !== messages.at(-1)?.id) return;
          await saveMessage(supabase, courseId, {
            ...responseMessage,
            id: replyId,
            metadata: { modelId },
          });
        } catch (error) {
          console.error("Saving the Brief reply failed:", error);
        }
      },
    });
    return { uiStream, attempt, waitMs: () => rateLimitWaitMs };
  };

  return createUIMessageStreamResponse({
    stream: waitingStream(request.signal, started, openAttempt).pipeThrough(
      timeoutAsError(request.signal),
    ),
    // Lets `onEnd` run when the client disconnects mid-reply.
    consumeSseStream: consumeStream,
  });
}

const replyTimeoutMessage = "The AI took too long to reply. Please try again.";

/**
 * Turns the abort a step's time limit causes into an error, which the
 * client shows with Retry; as an abort, the reply would just end. An abort
 * while `signal` is aborted is the client's own disconnect, and stays one.
 */
function timeoutAsError(signal: AbortSignal) {
  return new TransformStream<
    InferUIMessageChunk<BriefUIMessage>,
    InferUIMessageChunk<BriefUIMessage>
  >({
    transform(chunk, controller) {
      controller.enqueue(
        chunk.type === "abort" && !signal.aborted
          ? { type: "error", errorText: replyTimeoutMessage }
          : chunk,
      );
    },
  });
}

/** The longest a reply waits for the AI's rate limit, in all. */
const MAX_BUSY_WAIT_MS = 90_000;

type Chunk = InferUIMessageChunk<BriefUIMessage>;

/**
 * The reply stream of `openAttempt`. When the model call meets the
 * Gateway's rate limit before anything of the reply was written, it tells
 * the page the AI is busy, waits as long as the limit asks and asks again,
 * within `MAX_BUSY_WAIT_MS` since `started`. After that, or once the reply
 * has begun, the error goes to the Student as it is.
 */
function waitingStream(
  signal: AbortSignal,
  started: number,
  openAttempt: () => Promise<{
    uiStream: ReadableStream<Chunk>;
    attempt: { retrying: boolean };
    waitMs: () => number | null;
  }>,
) {
  return new ReadableStream<Chunk>({
    async start(controller) {
      try {
        for (;;) {
          const { uiStream, attempt, waitMs } = await openAttempt();
          // The chunks before the first one that carries content, held back
          // so that a repeated attempt does not repeat them.
          const opening: Chunk[] = [];
          let begun = false;
          let waitFor: number | null = null;
          for await (const chunk of uiStream) {
            if (waitFor !== null) continue;
            if (
              !begun &&
              (chunk.type === "start" || chunk.type === "start-step")
            ) {
              opening.push(chunk);
              continue;
            }
            const wait = waitMs();
            if (
              !begun &&
              chunk.type === "error" &&
              wait !== null &&
              Date.now() - started + wait <= MAX_BUSY_WAIT_MS
            ) {
              attempt.retrying = true;
              waitFor = wait;
              continue;
            }
            if (!begun) {
              begun = true;
              for (const held of opening) controller.enqueue(held);
            }
            controller.enqueue(chunk);
          }
          if (waitFor === null) return controller.close();
          controller.enqueue({
            type: "data-busy",
            data: {},
            transient: true,
          });
          await new Promise((resolve) => {
            const stop = () => {
              clearTimeout(timer);
              signal.removeEventListener("abort", stop);
              resolve(undefined);
            };
            const timer = setTimeout(stop, waitFor);
            signal.addEventListener("abort", stop);
          });
          if (signal.aborted) return controller.close();
        }
      } catch (error) {
        controller.error(error);
      }
    },
  });
}
