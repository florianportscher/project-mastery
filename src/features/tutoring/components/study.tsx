"use client";

import { BookOpenIcon, UploadIcon } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { EmptyState } from "@/components/empty-state";
import { PageFrame } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Briefing } from "@/features/tutoring/components/briefing";
import { PlanCard } from "@/features/tutoring/components/plan-card";
import { TopicList } from "@/features/tutoring/components/topic-list";
import {
  confirmPlan,
  openBriefing,
  prepareCourse,
} from "@/features/tutoring/server/actions";
import type { StudyState } from "@/features/tutoring/types";
import { useRefreshWhile } from "@/hooks/use-refresh-while";
import type { ActionResult } from "@/lib/validation/action";

type StudyProps = {
  course: { id: string; name: string };
  materialsHref: string;
  /** How many Materials are read, still being read, and failed. */
  materials: { parsed: number; running: number; failed: number };
  state: StudyState;
};

/**
 * The page a Course opens on: always the one next step, from preparing the
 * Course over planning it to its topics.
 */
export function Study({ course, materialsHref, materials, state }: StudyProps) {
  const { preparation, briefing, plan, topics } = state;
  useRefreshWhile(
    preparation.status === "running" ||
      Boolean(briefing?.working) ||
      (preparation.status !== "ready" && materials.running > 0),
  );
  const { run, pending, error } = useAction();
  const input = { courseId: course.id };

  if (preparation.status !== "ready") {
    return (
      <PageFrame title={course.name}>
        <Preparation
          materialsHref={materialsHref}
          materials={materials}
          preparation={preparation}
          pending={pending}
          onPrepare={() => run(() => prepareCourse(input))}
        />
        <Failure message={error} />
      </PageFrame>
    );
  }

  return (
    <PageFrame
      title={course.name}
      actions={
        plan?.confirmed && (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => run(() => openBriefing(input))}
          >
            Change the plan
          </Button>
        )
      }
    >
      {state.notIncluded.length > 0 && (
        <p className="rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground">
          Not part of these topics yet: {state.notIncluded.join(", ")}.
        </p>
      )}
      {briefing === null && (
        <EmptyState
          icon={<BookOpenIcon />}
          title="Plan your course"
          description={`Your tutor asks a few questions about your exam and what you know${state.hasOldExam ? ", and which old exam to keep for the end" : ""}. Then you get a plan.`}
          action={
            <Button
              disabled={pending}
              onClick={() => run(() => openBriefing(input))}
            >
              {pending && <Spinner />}
              Start planning
            </Button>
          }
        />
      )}
      {briefing && !plan?.confirmed && (
        <Briefing courseId={course.id} briefing={briefing} />
      )}
      {plan && (
        <PlanCard
          plan={plan}
          action={
            !plan.confirmed && (
              <Button
                disabled={pending || briefing?.working}
                onClick={() => run(() => confirmPlan(input))}
              >
                Confirm this plan
              </Button>
            )
          }
        />
      )}
      <Failure message={error} />
      <TopicList topics={topics} />
    </PageFrame>
  );
}

function Failure({ message }: { message: string | null }) {
  return (
    message && (
      <p role="alert" className="text-sm text-destructive">
        {message}
      </p>
    )
  );
}

/** Runs one Server Action at a time and keeps its failure to show. */
function useAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<ActionResult>) =>
    startTransition(async () => {
      setError(null);
      try {
        const result = await action();
        if (!result.ok) setError(result.message);
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  return { run, pending, error };
}

function Preparation({
  materialsHref,
  materials: { parsed, running, failed },
  preparation,
  pending,
  onPrepare,
}: {
  materialsHref: string;
  materials: StudyProps["materials"];
  preparation: StudyState["preparation"];
  pending: boolean;
  onPrepare: () => void;
}) {
  if (preparation.status === "running") {
    return (
      <EmptyState
        icon={<Spinner />}
        title="Preparing your course"
        description={`${preparation.progress ?? "Starting"}. This takes a few minutes. You can leave this page.`}
      />
    );
  }
  if (running > 0) {
    return (
      <EmptyState
        icon={<Spinner />}
        title="Reading your materials"
        description={`${parsed} of ${parsed + running} read. After that you can prepare the course.`}
        action={
          <Button variant="outline" asChild>
            <Link href={materialsHref}>See materials</Link>
          </Button>
        }
      />
    );
  }
  if (parsed === 0) {
    return (
      <EmptyState
        icon={<UploadIcon />}
        title="Upload your materials first"
        description="Your tutor teaches from your slides, scripts, exercise sheets and old exams."
        action={
          <Button asChild>
            <Link href={materialsHref}>Go to materials</Link>
          </Button>
        }
      />
    );
  }
  return (
    <EmptyState
      icon={<BookOpenIcon />}
      title={
        preparation.status === "failed"
          ? "The preparation failed"
          : "Prepare this course"
      }
      description={
        <>
          {preparation.status === "failed"
            ? preparation.failure
            : `Your tutor goes through ${parsed === 1 ? "your material" : `your ${parsed} materials`} and makes a list of topics. Upload everything you have first, old exams too.`}
          {failed > 0 &&
            ` ${failed === 1 ? "One material" : `${failed} materials`} could not be read and will be missing.`}
        </>
      }
      action={
        <Button disabled={pending} onClick={onPrepare}>
          {pending && <Spinner />}
          {preparation.status === "failed" ? "Try again" : "Prepare"}
        </Button>
      }
    />
  );
}
