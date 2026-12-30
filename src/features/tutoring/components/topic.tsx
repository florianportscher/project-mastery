"use client";

import { BookOpenIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { PageFrame } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { coursePath, topicPath } from "@/features/courses";
import { Chapter } from "@/features/tutoring/components/chapter";
import { Failure } from "@/features/tutoring/components/failure";
import { Line } from "@/features/tutoring/components/line";
import { NewMaterial } from "@/features/tutoring/components/new-material";
import { TaskCard } from "@/features/tutoring/components/task-card";
import { useAction } from "@/features/tutoring/hooks/use-action";
import {
  answerTask,
  finishReading,
  requestChapter,
  retryTopic,
  startTopic,
} from "@/features/tutoring/server/actions";
import type { TopicState } from "@/features/tutoring/types";
import { useRefreshWhile } from "@/hooks/use-refresh-while";

type TopicProps = { courseId: string; topicId: string; state: TopicState };

/** A topic's page: a first try at a task, then the chapter. */
export function Topic({ courseId, topicId, state }: TopicProps) {
  const { step, working, failure, task, chapter } = state;
  useRefreshWhile(working);
  const { run, pending, error } = useAction();
  const input = { courseId, topicId };
  const isOpenTask = step === "try" && task !== null && task.answer === null;

  return (
    <PageFrame
      eyebrow={
        <span className="text-sm text-muted-foreground">
          Topic {state.number} of {state.count}
        </span>
      }
      title={<Line>{state.title}</Line>}
    >
      <Line className="text-muted-foreground">{state.question}</Line>
      {state.isGone && (
        <p className="rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground">
          The pages of this topic were deleted or belong to other topics now.
          What you did here stays.
        </p>
      )}
      <NewMaterial
        courseId={courseId}
        topicId={topicId}
        pages={state.newPages}
      />
      {step === null && (
        <Beginning
          courseId={courseId}
          state={state}
          pending={pending}
          onStart={(first) => run(() => startTopic({ ...input, with: first }))}
        />
      )}
      {task && (
        <TaskCard
          task={task}
          isOpen={isOpenTask}
          isFolded={chapter !== null}
          pending={pending || working}
          onAnswer={(answer) =>
            run(() => answerTask({ ...input, taskId: task.id, answer }))
          }
          onSkip={() => run(() => requestChapter(input))}
        />
      )}
      {step === "solved" && !working && !chapter && !failure && (
        <section
          aria-label="Solved"
          className="flex flex-col items-start gap-3 rounded-xl border bg-card p-4"
        >
          <p>You solved it without help, so this topic is finished.</p>
          <div className="flex flex-wrap gap-2">
            <Onward courseId={courseId} next={state.next} />
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => run(() => requestChapter(input))}
            >
              Read the chapter anyway
            </Button>
          </div>
        </section>
      )}
      {working && !chapter && <Working step={step} state={state} />}
      {failure && !chapter && (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-xl border bg-card p-4 text-sm"
        >
          <p className="text-destructive">{failure}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => run(() => retryTopic(input))}
            >
              Try again
            </Button>
            {step === "try" && (
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => run(() => requestChapter(input))}
              >
                Go to the chapter
              </Button>
            )}
          </div>
        </div>
      )}
      <Failure message={error} />
      {chapter && (
        <>
          <Chapter
            courseId={courseId}
            topicId={topicId}
            chapter={chapter}
            documents={state.documents}
            working={working}
            progress={state.progress}
            failure={failure}
          />
          <div className="flex flex-wrap items-center gap-3 border-t pt-6">
            {step === "chapter" ? (
              <Button
                disabled={pending || working}
                onClick={() => run(() => finishReading(input))}
              >
                I have read it
              </Button>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  {step === "solved"
                    ? "This topic is finished."
                    : "You have read this chapter."}
                </p>
                <Onward courseId={courseId} next={state.next} />
              </>
            )}
          </div>
        </>
      )}
    </PageFrame>
  );
}

function Onward({
  courseId,
  next,
}: {
  courseId: string;
  next: TopicState["next"];
}) {
  return (
    <Button asChild>
      <Link href={next ? topicPath(courseId, next.id) : coursePath(courseId)}>
        {next ? "Next topic" : "Back to your plan"}
      </Link>
    </Button>
  );
}

function Working({
  step,
  state: { progress },
}: {
  step: TopicState["step"];
  state: TopicState;
}) {
  return (
    <div role="status">
      <EmptyState
        icon={<Spinner />}
        title={
          step === "try"
            ? "Your tutor is working"
            : "Your tutor writes your chapter"
        }
        description={`${progress ?? "Starting"}. ${step === "try" ? "This takes about a minute." : "This takes a few minutes."} You can leave this page.`}
      />
    </div>
  );
}

function Beginning({
  courseId,
  state: { canStart },
  pending,
  onStart,
}: {
  courseId: string;
  state: TopicState;
  pending: boolean;
  onStart: (first: "try" | "chapter") => void;
}) {
  if (!canStart) {
    return (
      <EmptyState
        icon={<BookOpenIcon />}
        title="Confirm your plan first"
        description="Your tutor teaches this topic the way your plan says."
        action={
          <Button asChild>
            <Link href={coursePath(courseId)}>Go to your plan</Link>
          </Button>
        }
      />
    );
  }
  return (
    <EmptyState
      icon={<BookOpenIcon />}
      title="Try a task first"
      description="Solve it, and the topic is finished. If you don't, your tutor writes a chapter that starts where you got stuck."
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Button disabled={pending} onClick={() => onStart("try")}>
            {pending && <Spinner />}
            Give me a task
          </Button>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => onStart("chapter")}
          >
            This is new to me, go to the chapter
          </Button>
        </div>
      }
    />
  );
}
