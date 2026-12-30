import Link from "next/link";
import type { ReactNode } from "react";
import { LocalTime } from "@/components/local-time";
import { PageFrame } from "@/components/page-frame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BackLink } from "@/features/developer/components/back-link";
import { CostTable } from "@/features/developer/components/cost-table";
import { EventLine } from "@/features/developer/components/event-line";
import { Section } from "@/features/developer/components/section";
import { StoryView } from "@/features/developer/components/story-view";
import { costLines, exactCostText } from "@/features/developer/domain/costs";
import {
  durationText,
  runTitle,
  title,
} from "@/features/developer/domain/event-text";
import type { CallRecord, Run } from "@/features/developer/types";
import {
  attemptPath,
  callPath,
  DEVELOPER_PATH,
  runTopicsPath,
} from "@/lib/developer-paths";
import { counted } from "@/lib/run-story";

/** One run: what it is for, step by step, its cost, and its timeline. */
export function RunView({
  run,
  resultHref,
}: {
  run: Run;
  /** Where the page of what it stored is, such as a Material's chunks. */
  resultHref?: string;
}) {
  const { story, attempts, attempt } = run;
  const calls = run.timeline.flatMap((entry) =>
    entry.kind === "call" ? [entry.call] : [],
  );
  const timeline = <Timeline run={run} />;
  return (
    <PageFrame
      variant="wide"
      eyebrow={<BackLink href={DEVELOPER_PATH} label="Developer view" />}
      title={runTitle(run)}
      actions={
        <>
          {resultHref && (
            <Button variant="outline" asChild>
              <Link href={resultHref}>View chunks</Link>
            </Button>
          )}
          {attempts.at(-1)?.outcome === "ready" && (
            <Button asChild>
              <Link href={runTopicsPath(run.id)}>
                Compare topics and materials
              </Link>
            </Button>
          )}
        </>
      }
    >
      {attempt && attempts.length > 1 && (
        <Attempts runId={run.id} attempts={attempts} shown={attempt.number} />
      )}
      {story && <StoryView story={story} calls={run.calls} />}
      {calls.length > 0 && (
        <Section title="Cost">
          <CostTable
            label="Task"
            lines={costLines(calls, (call) => title(call.task))}
          />
        </Section>
      )}
      <Section
        title="What happened"
        description="Every event and AI call by time, the oldest first."
      >
        {story && run.timeline.length > 0 ? (
          <details>
            <summary className="cursor-pointer text-sm">
              Show all {run.timeline.length}
            </summary>
            <div className="mt-3">{timeline}</div>
          </details>
        ) : (
          timeline
        )}
      </Section>
    </PageFrame>
  );
}

function Attempts({
  runId,
  attempts,
  shown,
}: {
  runId: string;
  attempts: Run["attempts"];
  shown: number;
}) {
  return (
    <nav aria-label="Preparations" className="flex flex-col gap-2 text-sm">
      <p className="text-muted-foreground">
        This course was prepared {attempts.length} times. Its topics are those
        of the last one that worked.
      </p>
      <ul className="flex flex-wrap gap-2">
        {attempts.map(({ number, startedAt, outcome, topics }) => (
          <li key={number}>
            <Button
              variant={number === shown ? "secondary" : "outline"}
              size="sm"
              asChild
            >
              <Link
                href={attemptPath(runId, number)}
                aria-current={number === shown ? "page" : undefined}
              >
                {number}. <LocalTime at={startedAt} /> ·{" "}
                {topics === null ? outcome : counted(topics, "topic")}
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Timeline({ run }: { run: Run }) {
  if (run.timeline.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nothing recorded: this material was parsed before the app kept a record,
        or has not started yet.
      </p>
    );
  }
  return (
    <ol
      aria-label="Timeline"
      className="flex flex-col divide-y rounded-xl border bg-card"
    >
      {run.timeline.map((entry) =>
        entry.kind === "event" ? (
          <li key={entry.event.id}>
            <EventLine event={entry.event} />
          </li>
        ) : (
          <li key={entry.call.id}>
            <CallLine call={entry.call} />
          </li>
        ),
      )}
    </ol>
  );
}

function CallLine({ call }: { call: CallRecord }) {
  return (
    <Link
      href={callPath(call.id)}
      className="flex flex-col gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm transition-colors hover:bg-muted/40 sm:flex-row"
    >
      <span className="w-36 shrink-0 text-muted-foreground">
        <LocalTime at={call.startedAt} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2 font-medium">
          <Badge variant="secondary">AI call</Badge>
          {title(call.task)}
          <span className="font-normal text-muted-foreground">
            {call.modelId}
          </span>
        </span>
        {call.failure && (
          <span className="break-words text-destructive">{call.failure}</span>
        )}
      </div>
      <CallFacts call={call} />
    </Link>
  );
}

function CallFacts({ call }: { call: CallRecord }): ReactNode {
  return (
    <span className="shrink-0 text-muted-foreground tabular-nums">
      {durationText(call)} · {call.inputTokens} in · {call.outputTokens} out ·{" "}
      <span className="text-foreground">
        {call.estimated && "about "}
        {exactCostText(call.costUsd)}
      </span>
    </span>
  );
}
