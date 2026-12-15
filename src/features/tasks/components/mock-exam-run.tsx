"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { ErrorState } from "@/components/error-state";
import { WaitingState } from "@/components/waiting-state";
import { Button } from "@/components/ui/button";
import { MockExamResult } from "@/features/tasks/components/mock-exam-result";
import { MockExamSitting } from "@/features/tasks/components/mock-exam-sitting";
import { mockExamPath } from "@/features/tasks/domain/exam-paths";
import { prepareExam, startExam } from "@/features/tasks/server/actions";
import type { MockExamRunPage } from "@/features/tasks/server/exam-page";

/** How often a waiting page asks whether the next step is there. */
const POLL_MS = 4000;

/**
 * A run of a Mock exam: preparing, ready to start, the sitting, waiting for
 * the feedback, and the result.
 */
export function MockExamRun({
  courseId,
  planHref,
  run,
}: {
  courseId: string;
  planHref: string;
  run: MockExamRunPage;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const waiting =
    (!run.prepared && !run.preparationFailed) ||
    (run.handedInAt !== null && run.gradedAt === null);

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, router]);

  const act = (
    action: () => Promise<{ ok: boolean; message?: string }>,
    after?: () => void,
  ) =>
    startTransition(async () => {
      setMessage(null);
      const result = await action();
      if (!result.ok) {
        setMessage(result.message ?? "That did not work.");
        return;
      }
      after?.();
      router.refresh();
    });

  const shell = (children: React.ReactNode) => (
    <>
      {children}
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </>
  );

  if (run.preparationFailed)
    return shell(
      <ErrorState
        title="The Mock exam could not be prepared"
        onRetry={() =>
          act(async () => {
            const result = await prepareExam({
              courseId,
              examId: run.examId,
              minutes: run.minutes,
            });
            if (result.ok)
              router.replace(`${mockExamPath(courseId)}/${result.data.runId}`);
            return result;
          })
        }
      />,
    );

  if (!run.prepared)
    return shell(
      <WaitingState
        title="Preparing the Mock exam"
        description="It takes a few minutes, and you can leave this page meanwhile."
      />,
    );

  if (!run.startedAt)
    return shell(
      <>
        <ul className="text-sm">
          <li>Time: {run.minutes} minutes</li>
          <li>Tasks: {run.tasks.length}, as printed</li>
          <li>Aids: {run.aids}</li>
        </ul>
        <p className="text-sm text-muted-foreground">
          There is no help, no pause and no feedback until you hand in. The
          clock goes on when you close the page.
        </p>
        <div>
          <Button
            disabled={pending}
            onClick={() => act(() => startExam({ courseId, runId: run.id }))}
          >
            Start
          </Button>
        </div>
      </>,
    );

  if (!run.handedInAt)
    return shell(<MockExamSitting courseId={courseId} run={run} />);

  return shell(
    <MockExamResult courseId={courseId} planHref={planHref} run={run} />,
  );
}
