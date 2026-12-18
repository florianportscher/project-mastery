import Link from "next/link";
import { CallDetail } from "@/features/dev-inspector/components/call-detail";
import { Flag } from "@/features/dev-inspector/components/inspector-parts";
import { blueprintLink } from "@/features/dev-inspector/domain/blueprint-links";
import { devSessionsPath } from "@/features/dev-inspector/domain/dev-paths";
import type { SessionEvent } from "@/features/dev-inspector/domain/session-events";
import type {
  DevCalls,
  DevSessionHeader,
} from "@/features/dev-inspector/types";

const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** A session's header and its rows, oldest first, each opening to its text. */
export function SessionTimeline({
  courseId,
  header,
  events,
  calls,
  timeZone,
}: {
  courseId: string;
  header: DevSessionHeader;
  events: SessionEvent[];
  calls: DevCalls;
  timeZone: string;
}) {
  const start = Date.parse(header.startedAt);
  const when = new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(start);
  const { totals } = header;
  return (
    <div className="space-y-3">
      <Link
        href={devSessionsPath(courseId)}
        className="text-xs text-muted-foreground"
      >
        ← Sessions
      </Link>
      <header className="space-y-1">
        <h2 className="text-lg font-semibold">Session of {when}</h2>
        <p className="text-sm">
          {header.finishedAt
            ? `Finished after ${clock(Date.parse(header.finishedAt) - start)}`
            : "Open"}
          {header.rating && ` · rated ${header.rating}/5`}
          {header.ratingNote && `: ${header.ratingNote}`}
        </p>
        <p className="text-sm text-muted-foreground">
          {calls.status === "ok" ? totals.calls : "–"} calls
          {totals.failed > 0 && ` (${totals.failed} failed)`} · cost{" "}
          {totals.cost === null ? "–" : `$${totals.cost.toFixed(4)}`}
        </p>
        {calls.status === "untraced" && (
          <p className="text-sm text-muted-foreground">
            No calls traced: no Langfuse keys are set.
          </p>
        )}
        {calls.status === "error" && (
          <Flag>Langfuse did not answer: {calls.message}</Flag>
        )}
        {calls.status === "ok" && calls.truncated && (
          <p className="text-sm text-muted-foreground">
            Only the newest calls were read: older ones are missing.
          </p>
        )}
      </header>
      {header.flags.length > 0 && (
        <section className="space-y-1 text-sm">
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
        </section>
      )}
      {header.now && (
        <section className="space-y-1 text-sm">
          <h3 className="font-medium">Now: {header.now.step}</h3>
          {header.now.kcs.length > 0 && (
            <table className="text-xs">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="pr-3">KC</th>
                  <th className="pr-3">Priority</th>
                  <th className="pr-3">Level</th>
                  <th className="pr-3">Due</th>
                  <th>Follow-up</th>
                </tr>
              </thead>
              <tbody>
                {header.now.kcs.map((kc) => (
                  <tr key={kc.name}>
                    <td className="pr-3">{kc.name}</td>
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
      )}
      <ol className="space-y-1">
        {events.map((event) => (
          <li
            key={event.id}
            id={event.id}
            className="scroll-mt-4 rounded border p-1.5 text-sm target:border-yellow-500"
          >
            <details>
              <summary className="cursor-pointer">
                <span className="mr-2 font-mono text-xs text-muted-foreground">
                  +{clock(Date.parse(event.time) - start)}
                </span>
                {event.summary}
              </summary>
              <div className="mt-1 space-y-2">
                <a
                  href={blueprintLink(event.kind)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-muted-foreground underline"
                >
                  Tutoring blueprint
                </a>
                {event.parts.map((p) => (
                  <div key={p.label}>
                    <div className="text-xs text-muted-foreground">
                      {p.label}
                    </div>
                    <pre className="max-h-[32rem] overflow-auto rounded bg-muted p-2 text-xs whitespace-pre-wrap">
                      {p.text}
                    </pre>
                  </div>
                ))}
                {event.call && <CallDetail callId={event.call.id} />}
              </div>
            </details>
          </li>
        ))}
      </ol>
    </div>
  );
}
