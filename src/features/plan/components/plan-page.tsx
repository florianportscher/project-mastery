import { ListChecksIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/empty-state";
import { ListRow } from "@/components/list-row";
import { PageFrame } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { PlanSection } from "@/features/plan/components/plan-section";
import type { Plan } from "@/features/plan/domain/plan";
import type { Counted } from "@/features/plan/domain/priority";

/** Each Priority's section, highest first. */
const HEADINGS = { 3: "Learn first", 2: "Then", 1: "Last" } as const;

/** Why the ideas of a section stand there, from what was counted. */
const WHY: Record<Counted, Record<3 | 2 | 1, string>> = {
  "old-exams": {
    3: "Asked in two or more old exam tasks, or the exam stresses them, or needed for one of these",
    2: "Asked in one old exam task, or in two or more other Exercises, or needed for a higher idea",
    1: "Not asked in the old exams",
  },
  "old-exams-only": {
    3: "Asked in two or more old exam tasks, or the exam stresses them, or needed for one of these",
    2: "Asked in one old exam task, or needed for a higher idea",
    1: "Not asked in the old exams",
  },
  exercises: {
    3: "The exam stresses them, or they are needed for one of these",
    2: "In two or more Exercises, or needed for a higher idea",
    1: "In fewer than two Exercises",
  },
};

/**
 * A Course's Plan: at the top what comes next with Start, and asking or
 * sending something of one's own beside it; below, the ideas in order in
 * three sections, each with why, and the goal's line between two of them.
 * What the Brief leaves out comes last, with a link to it.
 */
export function PlanPage({
  courseName,
  plan,
  examLine,
  briefHref,
  courseMapHref,
  welcome,
  start,
  continuing = false,
  levels,
  own,
  notice,
}: {
  courseName: string;
  plan: Plan;
  /** What the exam's date says, such as "Dec 20, 2026 · 12 days left". */
  examLine: string;
  briefHref: string;
  courseMapHref: string;
  /** The demo account's welcome, shown above the plan. */
  welcome?: ReactNode;
  /** Start, or Continue with an open session. */
  start?: ReactNode;
  /** A session is open and begun: Start is Continue. */
  continuing?: boolean;
  /** Each KC's level and when it comes back. */
  levels: Record<string, string>;
  /** The own question and photo, beside Start. */
  own?: ReactNode;
  /** What waits for an answer, such as exams found, under the header. */
  notice?: ReactNode;
}) {
  if (plan.total === 0 && plan.leftOut.length === 0) {
    return (
      <PageFrame title={courseName}>
        {welcome}
        {notice}
        <EmptyState
          icon={<ListChecksIcon />}
          title="No plan yet"
          description="The plan appears once the Course map is built."
          action={
            <Button asChild>
              <Link href={courseMapHref}>Open the Course map</Link>
            </Button>
          }
        />
      </PageFrame>
    );
  }
  const goal = plan.goalLine
    ? `Your goal, about ${plan.goalLine.share}% of the exam, is roughly here${plan.goalLine.guessed ? " (the app's guess: tell the Brief to change it)" : ""}`
    : "";
  const sections = ([3, 2, 1] as const).flatMap((priority) => {
    const rows = plan.entries.flatMap((entry, position) =>
      entry.priority === priority
        ? [
            {
              entry,
              level: levels[entry.kcId],
              goalAfter: plan.goalLine?.after === position + 1,
            },
          ]
        : [],
    );
    return rows.length > 0 ? [{ priority, rows }] : [];
  });
  const next = plan.entries.find((entry) => !entry.learned);

  return (
    <PageFrame
      title={courseName}
      description={
        <>
          <span>
            {plan.learned} of {plan.total} learned
          </span>
          {" · "}
          <span>{examLine}</span>
        </>
      }
    >
      {welcome}
      {notice}
      {plan.total > 0 && (
        <section
          aria-label="Next"
          className="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5"
        >
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-col gap-1">
              <p className="text-sm text-muted-foreground">
                {continuing ? "Your session is open" : "Next"}
              </p>
              <p className="text-lg font-semibold break-words">
                {continuing
                  ? "Go on where you stopped"
                  : (next?.name ?? "Everything in the plan is learned")}
              </p>
            </div>
            {start}
          </div>
          {own && <div className="sm:shrink-0">{own}</div>}
        </section>
      )}
      {sections.map(({ priority, rows }) => (
        <PlanSection
          key={priority}
          heading={HEADINGS[priority]}
          why={WHY[plan.counted][priority]}
          rows={rows}
          goal={goal}
        />
      ))}
      {plan.leftOut.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-base font-semibold">Left out</h2>
            <p className="text-sm text-muted-foreground">
              You left these out in the{" "}
              <Link href={briefHref} className="underline">
                Brief
              </Link>
              . Change it there to bring them back.
            </p>
          </div>
          <ul className="flex flex-col gap-2">
            {plan.leftOut.map(({ kcId, name }) => (
              <li key={kcId}>
                <ListRow dashed title={name} meta="You left this out" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </PageFrame>
  );
}
