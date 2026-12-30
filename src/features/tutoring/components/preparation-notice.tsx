"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { coursePath } from "@/features/courses";
import { StartButtons } from "@/features/tutoring/components/start-buttons";
import {
  startText,
  useSecondsUntil,
} from "@/features/tutoring/hooks/use-seconds-until";
import type { PreparationState } from "@/features/tutoring/types";
import { useRefreshWhile } from "@/hooks/use-refresh-while";

/** Beside the uploads: that the Course is about to be prepared, or is now. */
export function PreparationNotice({
  courseId,
  state,
}: {
  courseId: string;
  state: PreparationState;
}) {
  const startsAt = state.status === "none" ? state.startsAt : null;
  const seconds = useSecondsUntil(startsAt);
  const isRunning = state.status === "running";
  const isWaiting = state.status === "none" && state.isWaiting === true;
  useRefreshWhile(isRunning || isWaiting || startsAt !== null);
  if (!isRunning && startsAt === null) return null;
  return (
    <section
      aria-label="Preparation"
      className="flex flex-col gap-3 rounded-xl border bg-card px-4 py-3 text-sm sm:flex-row sm:items-center"
    >
      <p className="flex min-w-0 flex-1 items-center gap-2">
        <Spinner />
        {isRunning
          ? "Your course is being prepared."
          : `${startText(seconds)}.`}
      </p>
      {isRunning ? (
        <Button variant="outline" asChild>
          <Link href={coursePath(courseId)}>See the topics</Link>
        </Button>
      ) : (
        <StartButtons courseId={courseId} />
      )}
    </section>
  );
}
