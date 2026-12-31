"use client";

import { BookOpenIcon, UploadIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { PageFrame } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { topicPath } from "@/features/courses";
import { Briefing } from "@/features/tutoring/components/briefing";
import { Failure } from "@/features/tutoring/components/failure";
import { PlanCard } from "@/features/tutoring/components/plan-card";
import { Line } from "@/features/tutoring/components/line";
import { PreparationNotice } from "@/features/tutoring/components/preparation-notice";
import { StartButtons } from "@/features/tutoring/components/start-buttons";
import { TopicList } from "@/features/tutoring/components/topic-list";
import {
  confirmPlan,
  openBriefing,
  prepareCourse,
} from "@/features/tutoring/server/actions";
import { useAction } from "@/features/tutoring/hooks/use-action";
import {
  startText,
  useSecondsUntil,
} from "@/features/tutoring/hooks/use-seconds-until";
import type { StudyState } from "@/features/tutoring/types";
import { useRefreshWhile } from "@/hooks/use-refresh-while";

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
  const { preparation, briefing, plan, sections } = state;
  useRefreshWhile(
    preparation.status === "running" ||
      (preparation.status === "none" &&
        (preparation.startsAt !== null || preparation.isWaiting === true)) ||
      Boolean(briefing?.working) ||
      materials.running > 0,
  );
  const { run, pending, error } = useAction();
  const input = { courseId: course.id };

  if (!preparation.hasTopics) {
    return (
      <PageFrame title={course.name}>
        <Preparation
          courseId={course.id}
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
      <PreparationNotice
        courseId={course.id}
        state={preparation}
        changes={state.changes}
      />
      {briefing === null && (
        <EmptyState
          icon={<BookOpenIcon />}
          title="Plan your course"
          description={`${planningText(state)} Then you get a plan.`}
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
      <NextTopic courseId={course.id} state={state} />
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
      <TopicList
        courseId={course.id}
        canChange={preparation.status === "ready"}
        sections={sections}
        uncovered={state.uncovered}
        hasOldExam={state.hasOldExam}
      />
    </PageFrame>
  );
}

const planningText = ({ hasOldExam, hasSheet }: StudyState) => {
  const about = "Your tutor asks about your exam and what you know";
  if (!hasOldExam && !hasSheet) return `${about}.`;
  const which = [hasOldExam && "old exams", hasSheet && "exercise sheets"];
  return `${about}, and which ${which.filter(Boolean).join(" and ")} are relevant.`;
};

/** What to do now: the topic to begin or go on with. */
function NextTopic({
  courseId,
  state: { sections, nextTopicId, plan },
}: {
  courseId: string;
  state: StudyState;
}) {
  if (!plan?.confirmed) return null;
  const topics = sections.flatMap((section) => section.topics);
  const next = topics.find(({ id }) => id === nextTopicId);
  if (!next) {
    return (
      <p className="rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground">
        You have gone through all topics of your plan.
      </p>
    );
  }
  return (
    <section
      aria-label="Next topic"
      className="flex flex-col items-start gap-3 rounded-xl border bg-card p-4"
    >
      <h2 className="text-sm text-muted-foreground">
        {next.step ? "Go on with" : "Next"}: topic {topics.indexOf(next) + 1}
      </h2>
      <div className="flex flex-col gap-1">
        <Line className="text-lg font-medium">{next.title}</Line>
        <Line className="text-muted-foreground">{next.question}</Line>
      </div>
      <Button asChild>
        <Link href={topicPath(courseId, next.id)}>
          {next.step ? "Go on" : "Start"}
        </Link>
      </Button>
    </section>
  );
}

function Preparation({
  courseId,
  materialsHref,
  materials: { parsed, running, failed },
  preparation,
  pending,
  onPrepare,
}: {
  courseId: string;
  materialsHref: string;
  materials: StudyProps["materials"];
  preparation: StudyState["preparation"];
  pending: boolean;
  onPrepare: () => void;
}) {
  const startsAt = preparation.status === "none" ? preparation.startsAt : null;
  const seconds = useSecondsUntil(startsAt);
  if (preparation.status === "running") {
    return (
      <EmptyState
        icon={<Spinner />}
        title="Preparing your course"
        description={`${preparation.progress ?? "Starting"}. This takes about a minute. You can leave this page.`}
      />
    );
  }
  if (running > 0) {
    return (
      <EmptyState
        icon={<Spinner />}
        title="Reading your materials"
        description={`${parsed} of ${parsed + running} read. After that your course is prepared by itself. You can leave this page.`}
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
  const missing =
    failed > 0 &&
    ` ${failed === 1 ? "One material" : `${failed} materials`} could not be read and will be missing.`;
  if (startsAt !== null) {
    return (
      <EmptyState
        icon={<Spinner />}
        title={startText(seconds)}
        description={
          <>
            {`Your tutor goes through ${parsed === 1 ? "your material" : `your ${parsed} materials`} and makes a list of topics. If you have more, such as old exams, upload them first.`}
            {missing}
          </>
        }
        action={<StartButtons courseId={courseId} href={materialsHref} />}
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
          {missing}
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
