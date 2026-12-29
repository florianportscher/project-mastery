"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { MAX_MESSAGE_LENGTH } from "@/features/tutoring/schemas";
import { retryReply, sendMessage } from "@/features/tutoring/server/actions";
import type { ChatEntry, StudyState } from "@/features/tutoring/types";
import type { ActionResult } from "@/lib/validation/action";

/** The conversation in which the Student plans their Course. */
export function Briefing({
  courseId,
  briefing: { working, chat },
}: {
  courseId: string;
  briefing: NonNullable<StudyState["briefing"]>;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const busy = working || pending;

  // To the start of what is new, also when the page is opened again.
  const newest = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (chat.length > 1) newest.current?.scrollIntoView({ block: "start" });
  }, [chat.length]);

  function act(action: () => Promise<ActionResult>, after?: () => void) {
    startTransition(async () => {
      setError(null);
      try {
        const result = await action();
        if (result.ok) after?.();
        else setError(result.message);
      } catch {
        setError("Your message was not sent. Please try again.");
      }
    });
  }

  function send() {
    if (busy || !text.trim()) return;
    act(
      () => sendMessage({ courseId, text }),
      () => setText(""),
    );
  }

  return (
    <section aria-label="Planning" className="flex flex-col gap-4">
      <ol aria-label="Conversation" className="flex flex-col gap-4">
        {chat.map((entry, index) => (
          <li
            key={index}
            ref={index === chat.length - 1 ? newest : undefined}
            className="scroll-mt-4"
          >
            <Entry
              entry={entry}
              onRetry={
                index === chat.length - 1 && !busy
                  ? () => act(() => retryReply({ courseId }))
                  : undefined
              }
            />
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
      <form
        className="flex flex-col items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <Textarea
          aria-label="Your answer"
          placeholder="Your answer"
          value={text}
          maxLength={MAX_MESSAGE_LENGTH}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey) return;
            if (event.nativeEvent.isComposing) return;
            event.preventDefault();
            send();
          }}
        />
        <Button type="submit" disabled={busy || !text.trim()}>
          Send
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}

function Entry({
  entry: { from, text },
  onRetry,
}: {
  entry: ChatEntry;
  onRetry?: () => void;
}) {
  if (from === "tutor") return <Markdown>{text}</Markdown>;
  if (from === "student") {
    return (
      <p className="ml-auto w-fit max-w-[85%] rounded-xl bg-muted px-4 py-2 break-words whitespace-pre-wrap">
        {text}
      </p>
    );
  }
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
      <span className="text-destructive">{text}</span>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
