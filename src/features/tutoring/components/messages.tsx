"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { SpokenTextarea } from "@/features/dictation";
import { MAX_MESSAGE_LENGTH } from "@/features/tutoring/schemas";
import type { ChatEntry } from "@/features/tutoring/types";

/** What was said between the Student and the tutor. */
export function Messages({
  chat,
  busy,
  onRetry,
  tutorText = (text) => <Markdown>{text}</Markdown>,
}: {
  chat: ChatEntry[];
  /** Whether a reply is on its way. */
  busy: boolean;
  onRetry: () => void;
  tutorText?: (text: string) => ReactNode;
}) {
  // To the start of what is new, also when the page is opened again.
  const newest = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (chat.length > 1) newest.current?.scrollIntoView({ block: "start" });
  }, [chat.length]);

  return (
    <>
      <ol aria-label="Conversation" className="flex flex-col gap-4">
        {chat.map(({ from, text }, index) => (
          <li
            key={index}
            ref={index === chat.length - 1 ? newest : undefined}
            className="scroll-mt-4"
          >
            {from === "tutor" && tutorText(text)}
            {from === "student" && (
              <p className="ml-auto w-fit max-w-[85%] rounded-xl bg-muted px-4 py-2 break-words whitespace-pre-wrap">
                {text}
              </p>
            )}
            {from === "app" && (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-3 text-sm"
              >
                <span className="text-destructive">{text}</span>
                {index === chat.length - 1 && !busy && (
                  <Button variant="outline" size="sm" onClick={onRetry}>
                    Try again
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
      {busy && (
        <p
          role="status"
          className="flex items-center gap-2 text-sm text-muted-foreground"
        >
          <Spinner /> Your tutor is thinking
        </p>
      )}
    </>
  );
}

/** The field for the next message. Enter sends, Shift and Enter breaks. */
export function MessageForm({
  courseId,
  label,
  isShort = false,
  busy,
  onSend,
}: {
  courseId: string;
  label: string;
  /** One line until more is typed. */
  isShort?: boolean;
  busy: boolean;
  /** Sends the text and calls `sent` once it has arrived. */
  onSend: (text: string, sent: () => void) => void;
}) {
  const [text, setText] = useState("");
  const [isSpeaking, setSpeaking] = useState(false);
  const canSend = !busy && !isSpeaking && text.trim() !== "";
  function send() {
    if (canSend) onSend(text, () => setText(""));
  }
  return (
    <form
      className="flex flex-col items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <SpokenTextarea
        courseId={courseId}
        aria-label={label}
        placeholder={label}
        rows={isShort ? 1 : undefined}
        className={isShort ? "max-h-40 min-h-10" : undefined}
        value={text}
        maxLength={MAX_MESSAGE_LENGTH}
        onText={setText}
        onBusyChange={setSpeaking}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey) return;
          if (event.nativeEvent.isComposing) return;
          event.preventDefault();
          send();
        }}
      />
      <Button type="submit" disabled={!canSend}>
        Send
      </Button>
    </form>
  );
}
