import { BugIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { LocalTime } from "@/components/local-time";
import { PageFrame } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { BackLink } from "@/features/developer/components/back-link";
import { CostTable } from "@/features/developer/components/cost-table";
import { EventLine } from "@/features/developer/components/event-line";
import { Section } from "@/features/developer/components/section";
import {
  costLine,
  costLines,
  exactCostText,
} from "@/features/developer/domain/costs";
import { runTitle } from "@/features/developer/domain/event-text";
import type { Overview, RunSummary } from "@/features/developer/types";
import {
  DEVELOPER_CLEAR_PATH,
  DEVELOPER_SETTINGS_PATH,
  runPath,
} from "@/lib/developer-paths";

const LIST = "flex flex-col divide-y rounded-xl border bg-card";

/** The developer view's first page: costs, runs and the latest events. */
export function OverviewView({
  overview: { calls, runs, events, courseNames },
  backHref,
}: {
  overview: Overview;
  backHref: string;
}) {
  const courseOf = (courseId: string | null) =>
    (courseId && courseNames[courseId]) || "No course, or a deleted one";
  const runNames = new Map(runs.map((run) => [run.id, runTitle(run)]));
  return (
    <PageFrame
      variant="wide"
      eyebrow={<BackLink href={backHref} label="Courses" />}
      title="Developer view"
      actions={
        <>
          <Button variant="outline" asChild>
            <Link href={DEVELOPER_CLEAR_PATH}>Clear data</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href={DEVELOPER_SETTINGS_PATH}>Models and prompts</Link>
          </Button>
        </>
      }
      description="What the app recorded about your own account: every AI call, what it cost, and what happened."
    >
      {calls.length === 0 && events.length === 0 && (
        <EmptyState
          icon={<BugIcon />}
          title="Nothing recorded yet"
          description="Create a course and upload a material. Its parse shows up here."
        />
      )}
      {calls.length > 0 && (
        <Section
          title="Cost"
          description="Ours comes from the app's price table and counts against the limits. The Gateway's is what it says it charged."
        >
          <CostTable
            label="Task and model"
            lines={costLines(calls, (call) => `${call.task} · ${call.modelId}`)}
          />
          <CostTable
            label="Course"
            lines={costLines(calls, (call) => courseOf(call.courseId))}
          />
        </Section>
      )}
      {runs.length > 0 && (
        <Section
          title="Runs"
          description="Pieces of work with their AI calls and events in order, the latest first."
        >
          <ul aria-label="Runs" className={LIST}>
            {runs.map((run) => (
              <li key={run.id}>
                <RunLine run={run} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      {events.length > 0 && (
        <Section
          title="What happened"
          description="What you did and what the app decided, the latest first."
        >
          <ul aria-label="Events" className={LIST}>
            {events.map((event) => (
              <li key={event.id}>
                <EventLine
                  event={event}
                  about={
                    event.runId && (
                      <Link
                        href={runPath(event.runId)}
                        className="underline-offset-4 hover:underline"
                      >
                        {runNames.get(event.runId) ?? "a deleted run"}
                      </Link>
                    )
                  }
                />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </PageFrame>
  );
}

function RunLine({ run }: { run: RunSummary }) {
  const { calls, failed, costUsd } = costLine(run.id, run.calls);
  return (
    <Link
      href={runPath(run.id)}
      className="flex flex-col gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm transition-colors hover:bg-muted/40 sm:flex-row"
    >
      <span className="w-36 shrink-0 text-muted-foreground">
        <LocalTime at={run.lastAt} />
      </span>
      <span className="min-w-0 flex-1 truncate font-medium">
        {runTitle(run)}
        {run.kind === "parse" && run.courseName && (
          <span className="font-normal text-muted-foreground">
            {" "}
            in {run.courseName}
          </span>
        )}
      </span>
      <span className="shrink-0 tabular-nums">
        {run.preparations > 1 && `prepared ${run.preparations} times · `}
        {calls} {calls === 1 ? "call" : "calls"}
        {failed > 0 && (
          <span className="text-destructive"> ({failed} failed)</span>
        )}{" "}
        · {exactCostText(costUsd)}
      </span>
    </Link>
  );
}
