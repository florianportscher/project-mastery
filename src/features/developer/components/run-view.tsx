import Link from "next/link";
import { LocalTime } from "@/components/local-time";
import { PageFrame } from "@/components/page-frame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BackLink } from "@/features/developer/components/back-link";
import { ConversationLine } from "@/features/developer/components/conversation-line";
import { CostTable } from "@/features/developer/components/cost-table";
import { EventLine } from "@/features/developer/components/event-line";
import { Section } from "@/features/developer/components/section";
import { StoryView } from "@/features/developer/components/story-view";
import { costLines } from "@/features/developer/domain/costs";
import { runTitle, title } from "@/features/developer/domain/event-text";
import type {
  CallRecord,
  Run,
  TimelineEntry,
} from "@/features/developer/types";
import {
  attemptPath,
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
          {run.hasTopics && (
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
      {story && <StoryView story={story} record={run} />}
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
        description="Every event and AI conversation by time, the oldest first."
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
      {linesOf(run).map((line) =>
        line.kind === "event" ? (
          <li key={line.event.id}>
            <EventLine event={line.event} />
          </li>
        ) : (
          <li key={line.calls[0]!.id}>
            <CallsLine
              line={line}
              tools={toolsOf(run.conversations, line.calls)}
            />
          </li>
        ),
      )}
    </ol>
  );
}

type CallsOfOne = {
  kind: "calls";
  /** The call their conversation began with. */
  first: string;
  calls: CallRecord[];
};

/** The timeline, in which calls right after each other in a chat are one. */
function linesOf({ timeline, conversations }: Run) {
  const firstOf = new Map(
    conversations.flatMap(({ calls }) => calls.map((id) => [id, calls[0]!])),
  );
  const lines: Array<(TimelineEntry & { kind: "event" }) | CallsOfOne> = [];
  for (const entry of timeline) {
    if (entry.kind === "event") {
      lines.push(entry);
      continue;
    }
    const first = firstOf.get(entry.call.id) ?? entry.call.id;
    const last = lines.at(-1);
    if (last?.kind === "calls" && last.first === first) {
      last.calls.push(entry.call);
    } else lines.push({ kind: "calls", first, calls: [entry.call] });
  }
  return lines;
}

const toolsOf = (
  conversations: Run["conversations"],
  calls: CallRecord[],
): string[] =>
  conversations
    .flatMap(({ tools }) => tools)
    .filter(({ call }) => calls.some(({ id }) => id === call))
    .map(({ name }) => name);

function CallsLine({
  line: { first, calls },
  tools,
}: {
  line: CallsOfOne;
  tools: string[];
}) {
  const [call] = calls;
  const sum = (of: (each: CallRecord) => number) =>
    calls.reduce((total, each) => total + of(each), 0);
  return (
    <ConversationLine first={first} calls={calls} tools={tools}>
      <span className="flex flex-col gap-x-4 gap-y-0.5 px-1 sm:flex-row">
        <span className="w-36 shrink-0 text-muted-foreground">
          <LocalTime at={call!.startedAt} />
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-2 font-medium">
          <Badge variant="secondary">AI</Badge>
          {title(call!.task)}
          <span className="font-normal text-muted-foreground">
            {[...new Set(calls.map(({ modelId }) => modelId))].join(", then ")}{" "}
            · {sum(({ inputTokens }) => inputTokens)} in ·{" "}
            {sum(({ outputTokens }) => outputTokens)} out
          </span>
          {call!.id !== first && (
            <span className="font-normal text-muted-foreground">goes on</span>
          )}
        </span>
      </span>
    </ConversationLine>
  );
}
