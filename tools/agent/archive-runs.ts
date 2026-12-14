/**
 * What `pnpm archive runs` archives and where each flag's note goes (issue
 * #486, docs/agents/cases.md): the choices, without any I/O.
 */

/** A map build of one of the maintainer's Courses. */
export type Build = {
  course_id: string;
  started_at: string;
  finished_at: string | null;
};

/** What an archived case says about the run it keeps. */
export type ArchivedRun = {
  caseId: string;
  kind: "map" | "session";
  courseId: string;
  /** The session of a `session` case. */
  sessionId?: string | null;
  startedAt: string | null;
  finishedAt: string | null;
};

const same = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && Date.parse(a) === Date.parse(b);

/** The Course of each finished build without a case, one case per build. */
export function runsToArchive(builds: Build[], cases: ArchivedRun[]): string[] {
  return builds
    .filter(
      (b) =>
        b.finished_at &&
        !cases.some(
          (c) =>
            c.kind === "map" &&
            c.courseId === b.course_id &&
            same(c.startedAt, b.started_at),
        ),
    )
    .map((b) => b.course_id);
}

/** A row of `developer_flags` on a map build. */
export type Flag = {
  id: string;
  course_id: string | null;
  note: string;
  /** The build's start; null for a flag sent before #512, which has `finished_at`. */
  started_at: string | null;
  finished_at: string | null;
};

/** Where a flag's note goes: appended to the case of its build, or not yet. */
export function flagTarget(
  flag: Flag,
  cases: ArchivedRun[],
):
  | { action: "append"; caseId: string }
  | { action: "wait"; reason: string }
  | { action: "lost" } {
  if (!flag.course_id) return { action: "lost" };
  const found = cases.find(
    (c) =>
      c.kind === "map" &&
      c.courseId === flag.course_id &&
      (flag.started_at
        ? same(c.startedAt, flag.started_at)
        : same(c.finishedAt, flag.finished_at)),
  );
  return found
    ? { action: "append", caseId: found.caseId }
    : {
        action: "wait",
        reason: "no case keeps that build (not finished, or rebuilt since)",
      };
}

/** A row of `developer_flags` on a session. */
export type SessionFlag = {
  id: string;
  course_id: string | null;
  session_id: string;
  note: string;
};

/**
 * What `archive runs` does for flags on sessions: the ids of the sessions to
 * archive (flagged, no case yet, each once), and where each flag's note goes.
 */
export function sessionFlagPlan(
  flags: SessionFlag[],
  cases: ArchivedRun[],
): { toArchive: string[] } {
  const kept = (id: string) =>
    cases.some((c) => c.kind === "session" && c.sessionId === id);
  return {
    toArchive: [
      ...new Set(
        flags.filter((f) => !kept(f.session_id)).map((f) => f.session_id),
      ),
    ],
  };
}

/** The case that keeps a flagged session, if there is one. */
export const sessionCaseOf = (flag: SessionFlag, cases: ArchivedRun[]) =>
  cases.find((c) => c.kind === "session" && c.sessionId === flag.session_id)
    ?.caseId;

/**
 * The line `archive runs` adds for a case it wrote without a model call, which
 * cannot be replayed or analysed: the calls never existed, are older than what
 * tracing kept, or were not found. Null when the case has calls.
 */
export function noCallsLine(caseId: string, archivedCalls: number) {
  return archivedCalls === 0 ? `case ${caseId}: no model calls found` : null;
}

/** A case id as `nextCaseId` makes it, e.g. 2026-11-29-map-1. */
export const CASE_ID = /^\d{4}-\d{2}-\d{2}-(map|session)-\d+$/;

const MAX_NOTE = 1000;

/** A flag's note as plain text: control characters other than newline and tab removed, trimmed, capped. */
export const cleanNote = (note: string) =>
  Array.from(note.replace(/\r\n?/g, "\n"))
    .filter((ch) => {
      const c = ch.codePointAt(0)!;
      if (c === 9 || c === 10) return true;
      return c > 31 && !(c >= 127 && c <= 159) && c !== 0x2028 && c !== 0x2029;
    })
    .join("")
    .trim()
    .slice(0, MAX_NOTE);

/** A note with a flag's cleaned note added below it. */
export const appendNote = (note: string | null, flagNote: string) =>
  [note, cleanNote(flagNote)].filter(Boolean).join("\n");
