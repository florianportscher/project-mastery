import { ListChecksIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import type { Plan, PlanEntry } from "@/features/plan/domain/plan";

const HEADINGS = {
  3: "Priority 3",
  2: "Priority 2",
  1: "Priority 1",
} as const;

/**
 * A Course's Plan: what is learned of what counts, the days until the exam,
 * then the KCs in order under their Priority, each with its reason. The
 * goal's line stands between two of them, and what the Brief leaves out at
 * the end with a link to it.
 */
export function PlanPage({
  courseName,
  plan,
  examLine,
  briefHref,
  courseMapHref,
  welcome,
  start,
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
  /** Start, or Continue with an open session, under the header. */
  start?: ReactNode;
  /** Each KC's level and when it comes back. */
  levels: Record<string, string>;
  /** The own question and photo, under the plan. */
  own?: ReactNode;
  /** What waits for an answer, such as exams found, under the header. */
  notice?: ReactNode;
}) {
  if (plan.total === 0 && plan.leftOut.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        {welcome}
        <PageHeader title={courseName} />
        {notice}
        <EmptyState
          icon={<ListChecksIcon className="size-6" />}
          title="No plan yet"
          description="The plan appears once the Course map is built."
          action={
            <Button asChild>
              <Link href={courseMapHref}>Open the Course map</Link>
            </Button>
          }
        />
      </div>
    );
  }
  const groups = ([3, 2, 1] as const).flatMap((priority) => {
    const entries = plan.entries
      .map((entry, position) => ({ entry, position }))
      .filter(({ entry }) => entry.priority === priority);
    return entries.length > 0 ? [{ priority, entries }] : [];
  });

  return (
    <div className="flex flex-col gap-6">
      {welcome}
      <PageHeader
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
      />
      {notice}
      {start}
      {groups.map(({ priority, entries }) => (
        <section key={priority} className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">{HEADINGS[priority]}</h2>
          <ol className="flex flex-col gap-1">
            {entries.map(({ entry, position }) => (
              <li key={entry.kcId} className="flex flex-col gap-1">
                <EntryRow entry={entry} level={levels[entry.kcId]} />
                {plan.goalLine?.after === position + 1 && (
                  <GoalLine {...plan.goalLine} />
                )}
              </li>
            ))}
          </ol>
        </section>
      ))}
      {plan.leftOut.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">Left out</h2>
          <p className="text-sm text-muted-foreground">
            You left these out in the{" "}
            <Link href={briefHref} className="underline">
              Brief
            </Link>
            . Change it there to bring them back.
          </p>
          <ul className="flex flex-col gap-1">
            {plan.leftOut.map(({ kcId, name }) => (
              <li
                key={kcId}
                className="flex items-baseline justify-between gap-4 rounded-md border border-dashed px-3 py-2 text-sm"
              >
                <span>{name}</span>
                <span className="text-muted-foreground">You left this out</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {own}
    </div>
  );
}

function EntryRow({
  entry,
  level,
}: {
  entry: PlanEntry;
  level: string | undefined;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 rounded-md border px-3 py-2 text-sm">
      <span className="font-medium">{entry.name}</span>
      <span className="text-muted-foreground">
        {level && <span className="mr-3 font-medium">{level}</span>}
        {entry.reason}
      </span>
    </div>
  );
}

function GoalLine({ share, guessed }: { share: number; guessed: boolean }) {
  return (
    <p
      role="separator"
      className="border-t-2 border-primary pt-1 text-sm text-primary"
    >
      Your goal, about {share}% of the exam, is roughly here
      {guessed && " (the app's guess: tell the Brief to change it)"}
    </p>
  );
}
