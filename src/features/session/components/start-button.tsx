"use client";

import { Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { startSession } from "@/features/session/server/actions";

/**
 * Start on the plan page: opens the session's quick questions. With a
 * session open it leads back to it instead.
 */
export function StartButton({
  courseId,
  sessionHref,
}: {
  courseId: string;
  /** Where the open session goes on; null when none is open. */
  sessionHref: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  if (sessionHref)
    return (
      <Button asChild size="lg" className="w-full px-6 sm:w-auto sm:self-start">
        <Link href={sessionHref}>Continue</Link>
      </Button>
    );
  return (
    <div className="flex flex-col gap-2 sm:items-start">
      <Button
        size="lg"
        className="w-full px-6 sm:w-auto"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setMessage(null);
            const result = await startSession({ courseId });
            if (result && !result.ok) setMessage(result.message);
          })
        }
      >
        {pending && <Loader2Icon className="animate-spin" />}
        Start
      </Button>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  );
}
