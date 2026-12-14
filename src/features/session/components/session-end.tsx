"use client";

import { Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ListRow } from "@/components/list-row";
import { PageFrame } from "@/components/page-frame";
import { Textarea } from "@/components/ui/textarea";
import { rateSession } from "@/features/session/server/actions";
import type { SessionEnd as End } from "@/features/session/server/queries";

const GROUPS = [
  { key: "alone", title: "Alone", empty: "Nothing this time." },
  { key: "withHelp", title: "With help", empty: "Nothing this time." },
  { key: "wrong", title: "Not right", empty: "Nothing this time." },
] as const;

/**
 * A session's closing page: this session's ideas in three groups, alone, with help and not
 * right, each with when it comes back, and a rating from 1 to 5 with a short note.
 */
export function SessionEnd({
  courseId,
  sessionId,
  end,
  planHref,
  developer,
}: {
  courseId: string;
  sessionId: string;
  end: End;
  planHref: string;
  /** Send to developer, for developers only. */
  developer?: ReactNode;
}) {
  const [pending, startTransition] = useTransition();
  const [rating, setRating] = useState<number | null>(
    end.rating?.value ?? null,
  );
  const [note, setNote] = useState(end.rating?.note ?? "");
  const [saved, setSaved] = useState(end.rating !== null);
  const [message, setMessage] = useState<string | null>(null);

  return (
    <PageFrame title="This session is done">
      {GROUPS.map(({ key, title, empty }) => (
        <section key={key} className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">{title}</h2>
          {end[key].length === 0 ? (
            <p className="text-sm text-muted-foreground">{empty}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {end[key].map((kc) => (
                <li key={kc.kcId}>
                  <ListRow title={kc.name} meta={kc.line} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">How was this session?</h2>
        <div role="group" aria-label="Rating" className="flex gap-2">
          {[1, 2, 3, 4, 5].map((value) => (
            <Button
              key={value}
              variant={rating === value ? "default" : "outline"}
              aria-pressed={rating === value}
              onClick={() => {
                setRating(value);
                setSaved(false);
              }}
            >
              {value}
            </Button>
          ))}
        </div>
        <Textarea
          aria-label="A short note"
          placeholder="A short note (optional)"
          value={note}
          maxLength={500}
          onChange={(event) => {
            setNote(event.target.value);
            setSaved(false);
          }}
        />
        <div className="flex items-center gap-3">
          <Button
            className="self-start"
            disabled={pending || rating === null || saved}
            onClick={() =>
              startTransition(async () => {
                setMessage(null);
                const result = await rateSession({
                  courseId,
                  sessionId,
                  rating: rating!,
                  note,
                });
                if (result.ok) setSaved(true);
                else setMessage(result.message);
              })
            }
          >
            {pending && <Loader2Icon className="animate-spin" />}
            {saved ? "Thank you" : "Send"}
          </Button>
          {message && (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          )}
        </div>
      </section>
      <div className="flex items-center gap-4">
        <Button asChild variant="outline">
          <Link href={planHref}>Back to the plan</Link>
        </Button>
        {developer}
      </div>
    </PageFrame>
  );
}
