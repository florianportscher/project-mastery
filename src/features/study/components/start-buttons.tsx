"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  SESSION_LENGTHS,
  TODAY_MESSAGES,
} from "@/features/study/domain/today-messages";

const DEFAULT_MINUTES = 30;

/**
 * The session length picker: 15, 30 or 45 minutes, or Open (null). A
 * radio group, the chosen length shown filled.
 */
function LengthControl({
  minutes,
  onChange,
}: {
  minutes: number | null;
  onChange: (minutes: number | null) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Session length"
      className="inline-flex h-8 w-fit items-stretch gap-0.5 rounded-lg border bg-muted p-0.5"
    >
      {[...SESSION_LENGTHS, null].map((length) => (
        <Button
          key={length ?? "open"}
          type="button"
          role="radio"
          aria-checked={minutes === length}
          size="sm"
          className="h-auto"
          variant={minutes === length ? "default" : "ghost"}
          onClick={() => onChange(length)}
        >
          {length === null ? "Open" : `${length} min`}
        </Button>
      ))}
    </div>
  );
}

/**
 * "Study this Topic" on a Topic's page: a button that links to the new Chat
 * with `?topic=` and, unless Open, `&minutes=`, and the length control.
 */
export function StudyTopicButton({
  topicId,
  chatHref,
  lastMinutes,
}: {
  topicId: string;
  chatHref: string;
  lastMinutes: number | null;
}) {
  const [minutes, setMinutes] = useState<number | null>(
    lastMinutes ?? DEFAULT_MINUTES,
  );
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button asChild>
        <Link
          href={`${chatHref}?topic=${encodeURIComponent(topicId)}${minutes === null ? "" : `&minutes=${minutes}`}`}
        >
          Study this Topic
        </Link>
      </Button>
      <LengthControl minutes={minutes} onChange={setMinutes} />
    </div>
  );
}

const LABELS: Record<string, string> = {
  [TODAY_MESSAGES.review]: "Just review",
  [TODAY_MESSAGES.exam]: "Exam problems",
};

/**
 * The Today card's way into a new Chat: the length control and one button
 * per first message. "Let's start." is the primary button, "Start · 30
 * min" ("Start" for Open); the others are smaller. Each links to
 * `chatHref` with `?say=` and, unless Open, `&minutes=`.
 */
export function StartButtons({
  messages,
  chatHref,
  lastMinutes,
}: {
  messages: string[];
  chatHref: string;
  lastMinutes: number | null;
}) {
  const [minutes, setMinutes] = useState<number | null>(
    lastMinutes ?? DEFAULT_MINUTES,
  );
  const href = (text: string) =>
    `${chatHref}?say=${encodeURIComponent(text)}${minutes === null ? "" : `&minutes=${minutes}`}`;
  const start = messages.includes(TODAY_MESSAGES.start);
  const others = messages.filter((text) => text !== TODAY_MESSAGES.start);
  return (
    <>
      <LengthControl minutes={minutes} onChange={setMinutes} />
      {start && (
        <Button asChild>
          <Link href={href(TODAY_MESSAGES.start)}>
            {minutes === null ? "Start" : `Start · ${minutes} min`}
          </Link>
        </Button>
      )}
      {others.map((text) => (
        <Button key={text} asChild size="sm" variant="outline">
          <Link href={href(text)}>{LABELS[text] ?? text}</Link>
        </Button>
      ))}
    </>
  );
}
