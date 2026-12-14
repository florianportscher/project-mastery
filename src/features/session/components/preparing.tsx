"use client";

import { Loader2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { retryPreparation } from "@/features/session/server/actions";

const POLL_MS = 2000;

const BEING_PREPARED = {
  quick: "Your first questions are being prepared…",
  chapter: "Your chapter is being prepared…",
  tasks: "Your tasks are being prepared…",
};

/**
 * What the session waits for while the preparation runs; it looks again
 * every two seconds. After a failed preparation, Try again.
 */
export function Preparing({
  courseId,
  what,
}: {
  courseId: string;
  /** Null when the preparation failed. */
  what: keyof typeof BEING_PREPARED | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (what === null) return;
    const timer = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [router, what]);

  if (what !== null)
    return (
      <p
        role="status"
        className="flex items-center gap-2 text-muted-foreground"
      >
        <Loader2Icon className="animate-spin" />
        {BEING_PREPARED[what]}
      </p>
    );
  return (
    <div className="flex flex-col items-start gap-2">
      <p>Preparing the next step did not work.</p>
      <Button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await retryPreparation({ courseId });
            if (result && !result.ok) setMessage(result.message);
          })
        }
      >
        {pending && <Loader2Icon className="animate-spin" />}
        Try again
      </Button>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  );
}
