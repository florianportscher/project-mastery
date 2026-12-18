"use client";

import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Markdown } from "@/components/markdown";
import { WaitingState } from "@/components/waiting-state";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { TaskFeedback } from "@/features/tasks/components/task-feedback";
import { UNSURE_MESSAGE } from "@/features/tasks/domain/feedback-parts";
import { tryFeedbackAgain } from "@/features/tasks/server/actions";
import type { MockExamRunPage } from "@/features/tasks/server/exam-page";

const RESULTS = {
  right: "Right",
  slip: "Right, with a slip",
  partly: "Partly right",
  wrong: "Wrong",
} as const;

/** The label of a task: its result, or why it has none. */
function label(task: MockExamRunPage["tasks"][number]): string {
  if (task.failed) return "The feedback failed";
  if (task.result !== "open") return RESULTS[task.result];
  const answered = Boolean(task.text?.trim()) || task.photos.length > 0;
  return answered ? "Could not be judged" : "Not reached";
}

/**
 * After handing in: waiting for the feedback, then each task as right,
 * partly right, wrong or not reached. No grade and no points.
 */
export function MockExamResult({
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

  if (!run.gradedAt)
    return (
      <WaitingState
        title="Handed in"
        description="The feedback comes in a few minutes, and you can leave this page meanwhile."
      />
    );

  const right = run.tasks.filter(
    (task) => task.result === "right" || task.result === "slip",
  ).length;
  const used =
    run.startedAt && run.handedInAt
      ? Math.max(
          1,
          Math.round(
            (Date.parse(run.handedInAt) - Date.parse(run.startedAt)) / 60_000,
          ),
        )
      : null;

  return (
    <>
      <h2 className="text-base font-semibold">Result</h2>
      <p className="text-sm font-medium">
        {right} of {run.tasks.length} tasks right
        {used !== null && ` · ${used} min used of ${run.minutes}`}
      </p>
      <p className="text-sm text-muted-foreground">
        It counts now: what went wrong comes back in your plan.{" "}
        <Link className="underline" href={planHref}>
          See the plan
        </Link>
      </p>
      {run.tasks.map((task, index) => (
        <Collapsible key={task.id} className="rounded-lg border text-sm">
          <h3 className="font-semibold">
            <CollapsibleTrigger className="group flex w-full items-center gap-2 px-4 py-3 text-left">
              <ChevronRightIcon
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-90"
              />
              Task {index + 1}: {label(task)}
            </CollapsibleTrigger>
          </h3>
          <CollapsibleContent className="flex flex-col gap-3 border-t px-4 py-3">
            <article className="text-sm">
              <Markdown>{task.statement}</Markdown>
            </article>
            {(task.text || task.read) && (
              <section aria-label="Your answer" className="flex flex-col gap-1">
                <h4 className="text-sm font-semibold">Your answer</h4>
                {task.text && (
                  <p className="text-sm whitespace-pre-wrap">{task.text}</p>
                )}
                {task.read && <Markdown>{task.read}</Markdown>}
              </section>
            )}
            {task.unsure && (
              <p className="text-sm text-muted-foreground">{UNSURE_MESSAGE}</p>
            )}
            {task.judgement && (
              <TaskFeedback
                title="Feedback"
                parts={task.parts}
                lines={task.judgement}
              />
            )}
            {task.solution && (
              <section aria-label="Solution" className="flex flex-col gap-1">
                <h4 className="text-sm font-semibold">Solution</h4>
                <Markdown>{task.solution}</Markdown>
              </section>
            )}
            {task.failed && (
              <div>
                <Button
                  variant="outline"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      setMessage(null);
                      const result = await tryFeedbackAgain({
                        courseId,
                        runId: run.id,
                        taskId: task.id,
                      });
                      if (!result.ok) setMessage(result.message);
                      router.refresh();
                    })
                  }
                >
                  Try again
                </Button>
              </div>
            )}
          </CollapsibleContent>
        </Collapsible>
      ))}
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </>
  );
}
