"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { coursePath, materialsPath } from "@/features/courses";
import { Failure } from "@/features/tutoring/components/failure";
import { StartButtons } from "@/features/tutoring/components/start-buttons";
import { useAction } from "@/features/tutoring/hooks/use-action";
import {
  startText,
  useSecondsUntil,
} from "@/features/tutoring/hooks/use-seconds-until";
import { prepareCourse } from "@/features/tutoring/server/actions";
import type { PreparationState, StudyState } from "@/features/tutoring/types";
import { useRefreshWhile } from "@/hooks/use-refresh-while";

/**
 * Beside the uploads or the topics: that the Course is about to be prepared
 * or its topics updated, or are now. With `changes` it stands above the
 * topics, and also says what they lack.
 */
export function PreparationNotice({
  courseId,
  state,
  changes,
}: {
  courseId: string;
  state: PreparationState;
  changes?: StudyState["changes"];
}) {
  const { status, hasTopics } = state;
  const startsAt = status === "none" ? state.startsAt : null;
  const seconds = useSecondsUntil(startsAt);
  const isRunning = status === "running";
  const isWaiting = status === "none" && state.isWaiting === true;
  useRefreshWhile(isRunning || isWaiting || startsAt !== null);
  const { run, pending, error } = useAction();

  const isWorking = isRunning || startsAt !== null || (isWaiting && !!changes);
  const lacks = changes && !isRunning ? changesText(changes) : "";
  const failure =
    changes && (status === "failed" || status === "ready") && state.failure;
  if (!isWorking && !lacks && !failure) return null;
  // What couldn't be read has to be read first, which the Materials offer.
  const canUpdate =
    status === "failed" ||
    (!!changes && changes.added.length + changes.deleted.length > 0);
  const text = isRunning
    ? hasTopics
      ? `Your topics are being updated.${changes ? " You can go on meanwhile." : ""}`
      : "Your course is being prepared."
    : startsAt !== null
      ? `${startText(seconds, hasTopics)}.`
      : isWaiting && changes
        ? "New files are being read. Then your topics are updated."
        : "";
  return (
    <section
      aria-label="Preparation"
      className="flex flex-col gap-3 rounded-xl border bg-card px-4 py-3 text-sm sm:flex-row sm:items-center"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {text && (
          <p className="flex items-center gap-2">
            <Spinner />
            {text}
          </p>
        )}
        {failure && <Failure message={failure} />}
        {lacks && <p className="break-words text-muted-foreground">{lacks}</p>}
        <Failure message={error} />
      </div>
      {isRunning && !changes && (
        <Button variant="outline" asChild>
          <Link href={coursePath(courseId)}>See the topics</Link>
        </Button>
      )}
      {startsAt !== null && <StartButtons courseId={courseId} />}
      {!isWorking && !canUpdate && changes!.unreadable.length > 0 && (
        <Button variant="outline" asChild>
          <Link href={materialsPath(courseId)}>See the materials</Link>
        </Button>
      )}
      {!isWorking && canUpdate && (
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => run(() => prepareCourse({ courseId }))}
        >
          {pending && <Spinner />}
          {status === "failed" ? "Try again" : "Update the topics"}
        </Button>
      )}
    </section>
  );
}

const changesText = ({ added, deleted, unreadable }: StudyState["changes"]) =>
  [
    added.length > 0 && `Not in these topics yet: ${added.join(", ")}.`,
    deleted.length > 0 &&
      `Deleted, but still in these topics: ${deleted.join(", ")}.`,
    unreadable.length > 0 &&
      `Could not be read, so not in these topics: ${unreadable.join(", ")}.`,
  ]
    .filter(Boolean)
    .join(" ");
