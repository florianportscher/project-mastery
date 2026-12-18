import Link from "next/link";
import { Flag } from "@/features/dev-inspector/components/inspector-parts";
import { cents } from "@/features/dev-inspector/components/origins";
import { devSessionPath } from "@/features/dev-inspector/domain/dev-paths";
import type { DevCalls, DevSessionRow } from "@/features/dev-inspector/types";

const cost = (value: number | null) => (value === null ? "–" : cents(value));

/** The Course's sessions, newest first, with their calls and cost. */
export function SessionList({
  courseId,
  sessions,
  calls,
  timeZone,
}: {
  courseId: string;
  sessions: DevSessionRow[];
  calls: DevCalls;
  timeZone: string;
}) {
  const when = new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  });
  return (
    <div className="space-y-3">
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
          Only the newest calls were read: older sessions may show fewer.
        </p>
      )}
      {sessions.length === 0 ? (
        <p className="text-sm text-muted-foreground">No sessions yet.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1">Started</th>
              <th>State</th>
              <th>Tasks</th>
              <th>Answers</th>
              <th>Rating</th>
              <th>Calls</th>
              <th>Cost</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.id} className="border-t">
                <td className="py-1">
                  <Link
                    href={devSessionPath(courseId, s.id)}
                    className="text-blue-700 hover:underline dark:text-blue-300"
                  >
                    {when.format(new Date(s.startedAt))}
                  </Link>
                </td>
                <td>{s.finishedAt ? "finished" : "open"}</td>
                <td>{s.tasks}</td>
                <td>{s.answers}</td>
                <td>{s.rating ?? "–"}</td>
                <td>
                  {calls.status === "ok" ? s.totals.calls : "–"}
                  {s.totals.failed > 0 && ` (${s.totals.failed} failed)`}
                </td>
                <td>{cost(s.totals.cost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
