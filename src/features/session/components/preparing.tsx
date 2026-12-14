"use client";

import { CheckIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ErrorState } from "@/components/error-state";
import { WaitingState } from "@/components/waiting-state";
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

  useEffect(() => {
    if (what === null) return;
    const timer = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [router, what]);

  if (what === null)
    return (
      <ErrorState
        heading="h1"
        title="Preparing the next step did not work."
        onRetry={() => retryPreparation({ courseId })}
      />
    );
  const steps = STEPS[what];
  const running = stage === "checking" ? steps.length - 1 : 0;
  return (
    <WaitingState
      heading="h1"
      title={TITLES[what]}
      description="You can leave this page. The preparation goes on, and Continue picks up where you stopped."
    >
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
              <span className="mx-1 size-2 rounded-full bg-primary" />
            ) : (
              <span className="size-4" />
            )}
            {step}
          </li>
        ))}
      </ol>
    </WaitingState>
  );
}
