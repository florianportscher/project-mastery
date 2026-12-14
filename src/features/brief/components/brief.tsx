"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isToolUIPart } from "ai";
import { CircleAlertIcon, RotateCcwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputProvider,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Markdown } from "@/components/markdown";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { emptyReplyMessage, messageText } from "@/lib/ai/reply";
import { DictationButton } from "@/features/dictation";
import { withNewStaticMessages } from "@/features/brief/domain/static-messages";
import {
  MAX_BRIEF_MESSAGE_LENGTH,
  briefMessageTooLongMessage,
} from "@/features/brief/schemas";
import type { BriefUIMessage, BriefWithMessages } from "@/features/brief/types";
import {
  DailyLimitNotice,
  refreshDailyLimitStatus,
  type DailyLimitStatus,
} from "@/features/usage";

type BriefProps = {
  brief: BriefWithMessages;
  dailyLimit: DailyLimitStatus;
};

/**
 * A Course's Brief: the conversation in which the AI asks about the exam.
 * Only the new message is sent; the server loads the stored history.
 */
export function Brief({ brief, dailyLimit: initialDailyLimit }: BriefProps) {
  const { courseId } = brief;
  const router = useRouter();
  const [inputError, setInputError] = useState<string | null>(null);
  // True while the Student dictates; Send waits for the text.
  const [dictating, setDictating] = useState(false);
  const messageBox = useRef<HTMLTextAreaElement>(null);
  const [dailyLimit, setDailyLimit] = useState(initialDailyLimit);
  const limitReached = dailyLimit.level === "reached";
  // True while the reply waits for the AI's rate limit.
  const [waiting, setWaiting] = useState(false);
  const {
    messages,
    setMessages,
    sendMessage,
    regenerate,
    status,
    error,
    clearError,
  } = useChat<BriefUIMessage>({
    onData: (part) => {
      if (part.type === "data-busy") setWaiting(true);
    },
    onFinish: ({ isError, isDisconnect }) => {
      setWaiting(false);
      // Every reply, or a refusal at the limit, can change the status.
      refreshDailyLimitStatus().then(setDailyLimit, () => {});
      // The reply may have changed the data in the panel. A refresh keeps
      // the client state, so the prompt's text stays.
      if (!isError && !isDisconnect) router.refresh();
    },
    id: `brief-${courseId}`,
    messages: brief.messages,
    // The database stores message ids as uuids.
    generateId: () => crypto.randomUUID(),
    transport: new DefaultChatTransport({
      api: "/api/brief",
      prepareSendMessagesRequest: ({ messages }) => ({
        body: { courseId, message: messages.at(-1) },
      }),
    }),
  });
  // `useChat` takes `messages` only once. A refresh can post the static
  // old-exam question, so it is appended as a reload would show it.
  useEffect(() => {
    setMessages((shown) => withNewStaticMessages(shown, brief.messages));
  }, [brief.messages, setMessages]);
  const isBusy = status === "submitted" || status === "streaming";
  const lastMessage = messages.at(-1);
  // A reply that only saved answers has no text: it shows while it streams.
  const isShown = (message: BriefUIMessage) =>
    messageText(message.parts) !== "" || (message === lastMessage && isBusy);
  // A reply with neither text nor saved answers fails like one that errored;
  // the server does not store it, so after a reload the Student's message
  // is the last one, which Retry answers again.
  const emptyReply =
    status === "ready" &&
    (lastMessage?.role === "user" ||
      (lastMessage?.role === "assistant" &&
        messageText(lastMessage.parts) === "" &&
        !lastMessage.parts.some(isToolUIPart)));

  async function handleSubmit({ text }: { text: string }) {
    if (text.trim() === "" || isBusy || limitReached) {
      throw new Error("Nothing to send.");
    }
    if (text.length > MAX_BRIEF_MESSAGE_LENGTH) {
      setInputError(briefMessageTooLongMessage);
      // Rejecting keeps the text in the input.
      throw new Error(briefMessageTooLongMessage);
    }
    setInputError(null);
    clearError();
    setWaiting(false);
    void sendMessage({ text });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4">
      <Conversation className="min-h-0">
        <ConversationContent className="mx-auto w-full max-w-3xl px-0">
          {messages.filter(isShown).map((message) => (
            <Message from={message.role} key={message.id}>
              <MessageContent data-testid="message-text">
                {message.role === "assistant" ? (
                  <Markdown
                    streaming={
                      status === "streaming" && message === lastMessage
                    }
                  >
                    {messageText(message.parts)}
                  </Markdown>
                ) : (
                  <p className="whitespace-pre-wrap">
                    {messageText(message.parts)}
                  </p>
                )}
              </MessageContent>
            </Message>
          ))}
          {isBusy && waiting ? (
            <Shimmer className="text-sm">
              The AI is busy. Your reply comes in a moment.
            </Shimmer>
          ) : (
            status === "submitted" && (
              <Shimmer className="text-sm">Thinking…</Shimmer>
            )
          )}
          {/* At the limit, the notice below explains the refusal. */}
          {(error || emptyReply) && !limitReached && (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertDescription>
                {error?.message ?? emptyReplyMessage}
              </AlertDescription>
              <AlertAction>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void regenerate()}
                >
                  <RotateCcwIcon />
                  Retry
                </Button>
              </AlertAction>
            </Alert>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-2">
        <DailyLimitNotice status={dailyLimit} />
        {/* Controlled, so a refused message stays in the input. */}
        <PromptInputProvider>
          <PromptInput onSubmit={handleSubmit}>
            <PromptInputBody>
              <PromptInputTextarea
                aria-label="Message"
                ref={messageBox}
                spellCheck={false}
                aria-invalid={inputError !== null}
                aria-describedby={inputError ? "brief-input-error" : undefined}
                placeholder="Tell the AI about your exam…"
                disabled={limitReached}
                onChange={() => setInputError(null)}
              />
            </PromptInputBody>
            <PromptInputFooter>
              <span />
              <div className="flex items-center gap-1">
                <DictationButton
                  textareaRef={messageBox}
                  disabled={limitReached}
                  onBusyChange={setDictating}
                  onError={setInputError}
                />
                <PromptInputSubmit
                  status={status}
                  disabled={limitReached || dictating}
                />
              </div>
            </PromptInputFooter>
          </PromptInput>
        </PromptInputProvider>
        {inputError && (
          <p
            id="brief-input-error"
            role="alert"
            className="text-sm text-destructive"
          >
            {inputError}
          </p>
        )}
      </div>
    </div>
  );
}
