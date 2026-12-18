import Link from "next/link";
import { OpenAllCalls } from "@/features/dev-inspector/components/fold";
import { Flag } from "@/features/dev-inspector/components/inspector-parts";
import {
  cents,
  CostBar,
  count,
  Legend,
} from "@/features/dev-inspector/components/origins";
import { StoryItemView } from "@/features/dev-inspector/components/story-item";
import { HowThisWorks } from "@/features/dev-inspector/components/how-tutoring-works";
import { sumShares } from "@/features/dev-inspector/domain/call-reading";
import { devSessionsPath } from "@/features/dev-inspector/domain/dev-paths";
import type { SessionNow } from "@/features/dev-inspector/domain/session-now";
import type { StoryPhase } from "@/features/dev-inspector/domain/session-story";
import {
  phaseBox,
  TUTORING_CHANGES,
} from "@/features/dev-inspector/domain/tutoring-system";
import { localDay } from "@/lib/time-zone";
import type {
  DevCalls,
  DevSessionHeader,
} from "@/features/dev-inspector/types";

const clock = (ms: number) => {
  const s = Math.round(Math.abs(ms) / 1000);
  return `${ms < 0 ? "−" : ""}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const costOf = (phase: StoryPhase) =>
  phase.readings.reduce((sum, r) => sum + (r.call.cost ?? 0), 0);

/**
 * A session as a report for a person: the figures, then the story in phases,
 * what the Student did and saw next to what each model call read and wrote.
 */
export function SessionReport({
  courseId,
  header,
  phases,
  calls,
  unread,
  timeZone,
}: {
  courseId: string;
  header: DevSessionHeader;
  phases: StoryPhase[];
  calls: DevCalls;
  unread: string | null;
  timeZone: string;
}) {
  const start = Date.parse(header.startedAt);
  const since = (time: string | null) =>
    time && clock(Date.parse(time) - start);
  const when = new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(start);
  const readings = phases.flatMap((p) => p.readings);
  const dearest = Math.max(0, ...readings.map((r) => r.call.cost ?? 0));
  const sessionDay = localDay(header.startedAt, timeZone);
  return (
    <div className="gap-8 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)]">
      <nav
        aria-label="Phases of the session"
        className="sticky top-4 hidden max-h-[calc(100vh-2rem)] self-start overflow-auto text-sm lg:block"
      >
        <Link
          href={devSessionsPath(courseId)}
          className="text-xs text-muted-foreground hover:underline"
        >
          ← Sessions
        </Link>
        <ul className="space-y-2 pt-3">
          <li>
            <a href="#summary" className="hover:underline">
              Summary
            </a>
          </li>
          {phases.map((phase) => (
            <li key={phase.id}>
              <a href={`#${phase.id}`} className="group block">
                <span className="group-hover:underline">{phase.title}</span>
                <span className="block text-xs text-muted-foreground">
                  {since(phase.time)}
                  {phase.readings.length > 0 && ` · ${cents(costOf(phase))}`}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 space-y-10 pb-16">
        <section id="summary" className="scroll-mt-4 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold">Session of {when}</h2>
              <p className="text-sm text-muted-foreground">
                {header.finishedAt
                  ? `Finished after ${clock(Date.parse(header.finishedAt) - start)} minutes`
                  : "Still open"}
                {header.rating && ` · rated ${header.rating} of 5`}
              </p>
            </div>
            {readings.length > 0 && <OpenAllCalls />}
          </div>
          <CallNotices calls={calls} unread={unread} />
          {readings.length > 0 && <Figures header={header} phases={phases} />}
          {header.flags.length > 0 && (
            <div className="space-y-1 text-sm">
              <h3 className="font-medium">Worth a look</h3>
              <ul className="list-disc pl-5">
                {header.flags.map((flag) => (
                  <li key={`${flag.rowId}-${flag.text}`}>
                    <a href={`#${flag.rowId}`} className="underline">
                      {flag.text}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
        {phases.map((phase) => (
          <section key={phase.id} id={phase.id} className="scroll-mt-4">
            <header className="flex flex-wrap items-baseline gap-x-3 border-t-2 pt-3 pb-4">
              <h3 className="text-lg font-semibold">{phase.title}</h3>
              <p className="text-sm text-muted-foreground">{phase.about}</p>
              <span className="ml-auto">
                <HowThisWorks
                  box={phaseBox(phase.kind)}
                  sessionDay={sessionDay}
                  changes={TUTORING_CHANGES}
                />
              </span>
            </header>
            <ol className="space-y-3">
              {phase.items.map((item) => (
                <StoryItemView
                  key={item.id}
                  item={item}
                  since={since(item.time)}
                  full={dearest}
                  sessionDay={sessionDay}
                />
              ))}
            </ol>
          </section>
        ))}
        {header.now && <Now now={header.now} />}
      </div>
    </div>
  );
}

/** Why calls are missing from the page, if they are. */
function CallNotices({
  calls,
  unread,
}: {
  calls: DevCalls;
  unread: string | null;
}) {
  if (calls.status === "untraced")
    return (
      <p className="text-sm text-muted-foreground">
        No model calls to show: no Langfuse keys are set.
      </p>
    );
  if (calls.status === "error")
    return <Flag>Langfuse did not answer: {calls.message}</Flag>;
  return (
    <>
      {unread && (
        <Flag>
          The calls&apos; input and output could not be read: {unread}
        </Flag>
      )}
      {calls.truncated && (
        <p className="text-sm text-muted-foreground">
          Only the Course&apos;s newest calls were read: older ones are missing.
        </p>
      )}
    </>
  );
}

/** What the session cost, in total, by origin and by phase. */
function Figures({
  header,
  phases,
}: {
  header: DevSessionHeader;
  phases: StoryPhase[];
}) {
  const readings = phases.flatMap((p) => p.readings);
  const sum = (
    of: (call: (typeof readings)[number]["call"]) => number | null,
  ) => readings.reduce((total, r) => total + (of(r.call) ?? 0), 0);
  const { totals } = header;
  const shares = sumShares(readings);
  const withCalls = phases.filter((p) => p.readings.length > 0);
  const dearest = Math.max(...withCalls.map(costOf));
  const output = sum((c) => c.outputTokens);
  const tiles = [
    {
      figure: totals.cost === null ? "–" : cents(totals.cost),
      says: `${totals.calls} model calls${totals.failed > 0 ? `, ${totals.failed} failed` : ""}`,
    },
    {
      figure: cents(sum((c) => c.inputCost)),
      says: `${count(sum((c) => c.inputTokens + c.cachedTokens))} tokens in`,
    },
    {
      figure: cents(sum((c) => c.outputCost)),
      says: `${count(output)} tokens out, ${output > 0 ? Math.round((100 * sum((c) => c.reasoningTokens)) / output) : 0}% reasoning`,
    },
  ];
  return (
    <>
      <ul className="flex flex-wrap gap-3">
        {tiles.map((tile) => (
          <li key={tile.says} className="rounded-lg border bg-card px-4 py-2">
            <span className="block text-xl font-semibold">{tile.figure}</span>
            <span className="text-xs text-muted-foreground">{tile.says}</span>
          </li>
        ))}
      </ul>
      <div className="space-y-2">
        <h3 className="text-sm font-medium">Where the cost goes</h3>
        <CostBar shares={shares} className="h-3.5" />
        <Legend shares={shares} />
        <p className="text-xs text-muted-foreground">
          Each call&apos;s cost in and out is billed; its split into parts (≈)
          is an estimate by length. These colours mark the same parts inside
          each call.
        </p>
      </div>
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr>
            <th className="py-1 font-normal">Phase</th>
            <th className="font-normal">From</th>
            <th className="pr-4 text-right font-normal">Calls</th>
            <th className="pr-4 text-right font-normal">Cost</th>
            <th className="w-2/5 font-normal" />
          </tr>
        </thead>
        <tbody>
          {withCalls.map((phase) => (
            <tr key={phase.id} className="border-t">
              <td className="py-1.5 pr-4">
                <a href={`#${phase.id}`} className="hover:underline">
                  {phase.title}
                </a>
              </td>
              <td className="pr-4 tabular-nums">
                {clock(Date.parse(phase.time) - Date.parse(header.startedAt))}
              </td>
              <td className="pr-4 text-right tabular-nums">
                {phase.readings.length}
              </td>
              <td className="pr-4 text-right tabular-nums">
                {cents(costOf(phase))}
              </td>
              <td>
                <CostBar shares={sumShares(phase.readings)} full={dearest} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** What comes next in an open session, and what it is calculated from. */
function Now({ now }: { now: SessionNow }) {
  return (
    <section id="now" className="scroll-mt-4 space-y-2 text-sm">
      <h3 className="border-t-2 pt-3 text-lg font-semibold">Now: {now.step}</h3>
      {now.kcs.length > 0 && (
        <table className="w-full text-left">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1 font-normal">KC</th>
              <th className="font-normal">Priority</th>
              <th className="font-normal">Level</th>
              <th className="font-normal">Due</th>
              <th className="font-normal">Follow-up</th>
            </tr>
          </thead>
          <tbody>
            {now.kcs.map((kc) => (
              <tr key={kc.name} className="border-t">
                <td className="py-1 pr-3">{kc.name}</td>
                <td className="pr-3">{kc.priority ?? "–"}</td>
                <td className="pr-3">{kc.level.replace("_", " ")}</td>
                <td className="pr-3">{kc.due ?? "–"}</td>
                <td>{kc.followUp ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
