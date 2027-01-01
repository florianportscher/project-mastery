"use client";

import { BookOpenIcon } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { EmptyState } from "@/components/empty-state";
import { PageFrame } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { coursePath, topicPath } from "@/features/courses";
import { AskTutor } from "@/features/tutoring/components/ask-tutor";
import { Chapter } from "@/features/tutoring/components/chapter";
import { Failure } from "@/features/tutoring/components/failure";
import { Line } from "@/features/tutoring/components/line";
import { NewMaterial } from "@/features/tutoring/components/new-material";
import { TaskCard } from "@/features/tutoring/components/task-card";
import { isOpenTask, type TopicStep } from "@/features/tutoring/domain/session";
import { useAction } from "@/features/tutoring/hooks/use-action";
import {
  answerTask,
  beginExplaining,
  giveUpTask,
  leaveTopic,
  noteChapterOpened,
  readAgain,
  requestChapter,
  requestTask,
  retryTopic,
  startTopic,
} from "@/features/tutoring/server/actions";
import type { TaskView, TopicState } from "@/features/tutoring/types";
import { useRefreshWhile } from "@/hooks/use-refresh-while";

type TopicProps = { courseId: string; topicId: string; state: TopicState };

/** Whether the chapter is what the Student reads now, or stands in the way. */
function chapterPlace(
  step: TopicStep | null,
  hasPractised: boolean,
): "open" | "folded" | "hidden" {
  if (step === "explain") return "hidden";
  const isOver = step === "solved" || step === "helped";
  return step === "practise" || (isOver && hasPractised) ? "folded" : "open";
}

/**
 * A topic's page: a first try at a task, the chapter, explaining it from
 * memory, then new tasks, and beside all of it the tutor to ask.
 */
export function Topic({ courseId, topicId, state }: TopicProps) {
  const { step, working, failure, chapter } = state;
  useRefreshWhile(working || state.questions.working);
  const { run, pending, error } = useAction();
  const input = { courseId, topicId };
  const busy = pending || working;
  const last = state.tasks.at(-1);
  const open =
    last && last.kind === step && isOpenTask(last) ? last : undefined;
  // One that was left for now is still solved alone, or with help.
  const unsolved =
    last?.kind === "practise" && last.verdict === null && !last.isGivenUp
      ? last
      : undefined;
  const asked = open ?? (unsolved?.answer === null ? unsolved : undefined);
  // An explanation without a word has nothing to show.
  const tasks = state.tasks.filter(
    (task) =>
      task.kind !== "explain" ||
      task === open ||
      task.answer !== null ||
      task.earlier.length > 0,
  );
  const place = unsolved
    ? "folded"
    : chapterPlace(
        step,
        tasks.some(({ kind }) => kind !== "try"),
      );
  const isExplained =
    state.guide?.isOverview === true &&
    tasks.some(
      ({ kind, verdict }) => kind === "explain" && verdict === "correct",
    );
  const isReading = chapter !== null && place === "open";
  // What was done before stands folded in one place, so that what counts now
  // is always near the top.
  const shown = isReading ? undefined : tasks.find((task) => task === last);
  const past = tasks.filter((task) => task !== shown);

  const nextTask = (label: string, variant?: "outline" | "ghost") => (
    <Button
      type="button"
      variant={variant}
      disabled={busy}
      onClick={() => run(() => requestTask(input))}
    >
      {label}
    </Button>
  );
  const leave = (
    <Button
      type="button"
      variant="ghost"
      disabled={busy}
      onClick={() => run(() => leaveTopic(input))}
    >
      Leave it for now
    </Button>
  );
  const toChapter = (label: string) =>
    !chapter &&
    !state.isGone && (
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={() => run(() => requestChapter(input))}
      >
        {label}
      </Button>
    );
  const onward = <Onward courseId={courseId} next={state.next} />;

  const insteadOfExplaining = (
    <>
      {chapter && (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => run(() => readAgain(input))}
        >
          Read the chapter again
        </Button>
      )}
      {nextTask("Skip it, give me a task", "ghost")}
      {leave}
    </>
  );

  const whileOpen = (task: TaskView): ReactNode => {
    switch (task.kind) {
      case "try":
        return (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => run(() => requestChapter(input))}
          >
            I don&apos;t know how, go to the chapter
          </Button>
        );
      case "explain":
        return insteadOfExplaining;
      case "practise":
        return (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() =>
                run(() => giveUpTask({ ...input, taskId: task.id }))
              }
            >
              I can&apos;t solve it, show me the solution
            </Button>
            {leave}
          </>
        );
    }
  };
  const card = (task: TaskView) => (
    <TaskCard
      key={task.id}
      courseId={courseId}
      task={task}
      isCurrent={task === open}
      isPast={task !== shown}
      pending={busy}
      onAnswer={(answer, sent) =>
        run(() => answerTask({ ...input, taskId: task.id, answer }), sent)
      }
      actions={whileOpen(task)}
      questions={state.guide?.questions}
    />
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col xl:flex-row">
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
        {step === null && !state.isGone && (
          <Beginning
            courseId={courseId}
            state={state}
            pending={pending}
            onStart={(first) =>
              run(() => startTopic({ ...input, with: first }))
            }
          />
        )}
        {past.length > 0 && (
          <details className="rounded-xl border bg-card p-4">
            <summary className="cursor-pointer text-sm font-medium">
              What you did so far
            </summary>
            <div className="flex flex-col gap-6 pt-4 [&>*+*]:border-t [&>*+*]:pt-6">
              {past.map(card)}
            </div>
          </details>
        )}
        {chapter && place !== "hidden" && (
          <FoldedChapter
            // Closed again for each new task.
            key={`chapter-${last?.id}`}
            isFolded={place === "folded"}
            isHelp={unsolved?.answer === null && !unsolved.helped}
            isFinished={isExplained}
            // An answer that is being checked may have to be tried again.
            isLocked={pending || (working && Boolean(unsolved?.answer))}
            onHelp={(opened) => run(() => noteChapterOpened(input), opened)}
          >
            <Chapter
              courseId={courseId}
              topicId={topicId}
              chapter={chapter}
              documents={state.documents}
              working={working}
              progress={state.progress}
              failure={isReading ? failure : null}
            />
          </FoldedChapter>
        )}
        {shown && card(shown)}

        {working && !isReading && <Working step={step} state={state} />}
        {failure && !isReading && (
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
              {step === "try" && toChapter("Go to the chapter")}
              {step === "explain" && insteadOfExplaining}
              {step === "practise" && !last?.isGivenUp && leave}
            </div>
          </div>
        )}
        <Failure message={error} />

        {step === "chapter" && isReading && (
          <div className="flex flex-wrap items-center gap-3 border-t pt-6">
            {!state.isGone && (
              <Button
                disabled={busy}
                onClick={() => run(() => beginExplaining(input))}
              >
                I have read it
              </Button>
            )}
            {leave}
          </div>
        )}
        {step === "practise" && last?.isGivenUp && !working && (
          <Ending label="Not solved">
            <p>
              Go through the solution, and ask your tutor what you don&apos;t
              understand.{" "}
              {isExplained
                ? "The topic stays finished."
                : "Then try another task: solving one without help finishes the topic."}
            </p>
            {nextTask("Give me another task")}
            {toChapter("Read the chapter")}
            {isExplained ? onward : leave}
          </Ending>
        )}
        {step === "read" && !working && (
          <Ending label="Not finished">
            <p>
              {state.isGone
                ? "You have read this chapter."
                : "This topic isn't finished yet. Solving one task without help finishes it, now or later."}
            </p>
            {onward}
            {!state.isGone && (
              <>
                {nextTask(
                  unsolved ? "Go on with your task" : "Give me a task",
                  "outline",
                )}
                {chapter && !unsolved && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => run(() => beginExplaining(input))}
                  >
                    Explain it from memory
                  </Button>
                )}
                {!unsolved && toChapter("Read the chapter")}
              </>
            )}
          </Ending>
        )}
        {step === "helped" && !working && (
          <Ending label="Solved with help">
            <p>
              You solved it with help, so this topic isn&apos;t finished yet.
              Solving another task alone finishes it.
            </p>
            {!state.isGone && nextTask("Give me another task")}
            {toChapter("Read the chapter")}
            {onward}
          </Ending>
        )}
        {step === "solved" && !working && (
          <Ending label={isExplained ? "Explained" : "Solved"}>
            <p>
              {isExplained
                ? "You explained it from memory. This topic only introduces its subject, so it is finished."
                : "You solved it without help, so this topic is finished."}
            </p>
            {onward}
            {isExplained &&
              !state.isGone &&
              nextTask(
                unsolved ? "Go on with your task" : "Give me a task anyway",
                "outline",
              )}
            {toChapter("Read the chapter anyway")}
          </Ending>
        )}
      </PageFrame>
      <AskTutor
        courseId={courseId}
        topicId={topicId}
        questions={state.questions}
        documents={state.documents}
        countsAsHelp={
          asked
            ? asked.kind !== "explain" && !asked.helped
            : working &&
              (step === "practise" || (step === "try" && last === undefined))
        }
      />
    </div>
  );
}

/** What was reached, a sentence about it, and where to go from here. */
function Ending({
  label,
  children: [text, ...actions],
}: {
  label: string;
  children: [text: ReactNode, ...actions: ReactNode[]];
}) {
  return (
    <section
      aria-label={label}
      className="flex flex-col items-start gap-3 rounded-xl border bg-card p-4"
    >
      {text}
      <div className="flex flex-wrap gap-2">{actions}</div>
    </section>
  );
}

/** The chapter, out of sight while the Student solves tasks. */
function FoldedChapter({
  isFolded,
  isHelp,
  isFinished,
  isLocked,
  onHelp,
  children,
}: {
  isFolded: boolean;
  /** Whether opening it now makes the open task one solved with help. */
  isHelp: boolean;
  /** Whether the topic stays finished, however the task goes. */
  isFinished: boolean;
  isLocked: boolean;
  /** Counts it as help, and calls `opened` once that is noted. */
  onHelp: (opened: () => void) => void;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  if (!isFolded) return children;
  return (
    <section aria-label="The chapter" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          aria-expanded={isOpen}
          disabled={!isOpen && isLocked}
          onClick={() => {
            if (!isOpen && isHelp) onHelp(() => setOpen(true));
            else setOpen(!isOpen);
          }}
        >
          <BookOpenIcon />
          {isOpen ? "Close the chapter" : "Open the chapter"}
        </Button>
        {isHelp && !isOpen && (
          <p className="text-xs text-muted-foreground">
            If you open it before your task is solved, it counts as solved with
            help{isFinished ? "." : " and doesn't finish the topic."}
          </p>
        )}
      </div>
      {isOpen && children}
    </section>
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
  // A topic that is solved can get its chapter too.
  const isWriting = !["try", "explain", "practise"].includes(step ?? "");
  return (
    <div role="status">
      <EmptyState
        icon={<Spinner />}
        title={
          isWriting ? "Your tutor writes your chapter" : "Your tutor is working"
        }
        description={`${progress ?? "Starting"}. ${isWriting ? "This takes one to two minutes." : "This takes about a minute."} You can leave this page.`}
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
      description="Solve it, and the topic is finished. If you don't, your tutor writes you a chapter on it, which also clears up what went wrong."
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
