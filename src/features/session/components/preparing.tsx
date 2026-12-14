"use client";

import { CheckIcon, Loader2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { retryPreparation } from "@/features/session/server/actions";

const POLL_MS = 2000;

const TITLES = {
  quick: "Your first questions are being prepared",
  chapter: "Your chapter is being prepared",
  tasks: "Your tasks are being prepared",
};

/** The steps of each preparation; the last is the one that checks. */
const STEPS = {
  quick: ["Writing the questions"],
  chapter: ["Writing the chapter"],
  tasks: ["Writing the tasks", "Checking the tasks"],
};

/**
 * What the session waits for while the preparation runs: its steps and
 * the one that is running, and that the Student can leave; it looks again
 * every two seconds. After a failed preparation, Try again.
 */
export function Preparing({
  courseId,
  what,
  stage,
}: {
  courseId: string;
  /** Null when the preparation failed. */
  what: keyof typeof TITLES | null;
  /** How far the preparation is; null when not known. */
  stage: "writing" | "checking" | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (what === null) return;
    const timer = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [router, what]);

  if (what !== null) {
    const steps = STEPS[what];
    const running = stage === "checking" ? steps.length - 1 : 0;
    return (
      <div role="status" className="flex flex-col gap-3 px-4 py-6">
        <h1 className="text-lg font-semibold">{TITLES[what]}</h1>
        <ol className="flex flex-col gap-1 text-sm">
          {steps.map((step, index) => (
            <li
              key={step}
              aria-current={index === running ? "step" : undefined}
              className={`flex items-center gap-2 ${index === running ? "font-medium" : "text-muted-foreground"}`}
            >
              {index < running ? (
                <CheckIcon className="size-4" />
              ) : index === running ? (
                <Loader2Icon className="size-4 animate-spin" />
              ) : (
                <span className="size-4" />
              )}
              {step}
            </li>
          ))}
        </ol>
        <p className="text-sm text-muted-foreground">
          You can leave this page. The preparation goes on, and Continue picks
          up where you stopped.
        </p>
      </div>
    );
  }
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
