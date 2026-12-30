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
import { costLines, exactCostText } from "@/features/developer/domain/costs";
import {
  durationText,
  runTitle,
  title,
} from "@/features/developer/domain/event-text";
import type { CallRecord, Run } from "@/features/developer/types";
import { callPath, DEVELOPER_PATH } from "@/lib/developer-paths";

/** One run: its events and AI calls in the order they happened, its cost. */
export function RunView({
  run,
  resultHref,
}: {
  run: Run;
  /** Where the page of what it stored is, such as a Material's chunks. */
  resultHref?: string;
}) {
  const calls = run.timeline.flatMap((entry) =>
    entry.kind === "call" ? [entry.call] : [],
  );
  return (
    <PageFrame
      variant="wide"
      eyebrow={<BackLink href={DEVELOPER_PATH} label="Developer view" />}
      title={runTitle(run)}
      actions={
        resultHref && (
          <Button variant="outline" asChild>
            <Link href={resultHref}>View chunks</Link>
          </Button>
        )
      }
    >
      {calls.length > 0 && (
        <Section title="Cost">
          <CostTable
            label="Model"
            lines={costLines(calls, (call) => call.modelId)}
          />
        </Section>
      )}
      <Section
        title="What happened"
        description="The oldest first. Open an AI call to read what went in and what came out."
      >
        {run.timeline.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing recorded: this material was parsed before the app kept a
            record, or has not started yet.
          </p>
        ) : (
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
        )}
      </Section>
    </PageFrame>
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
