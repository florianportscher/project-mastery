import {
  type ArchivedCall,
  type ArchivedMaterial,
  archivedCall,
  type Manifest,
  manifestOf,
  utc,
} from "./archive-bundle";
import type { Raw } from "./inspect";

/**
 * A `session` case (issue #628, docs/agents/cases.md): one session with its
 * chapter, tasks, answers, results and model calls, assembled from what the
 * archive read, without any I/O. Photos are not archived: an answer keeps how
 * many there were.
 */

export type SessionSnapshot = {
  course: { id: string; name: string };
  session: {
    id: string;
    startedOn: string;
    startedAt: string;
    finishedAt: string | null;
    selfRating: string | null;
    rating: number | null;
    ratingNote: string | null;
    question: string | null;
  };
  chapter: {
    id: string;
    status: string;
    version: number;
    /** The text now, and before the last change. */
    text: string;
    previousText: string | null;
    question: string | null;
    reply: string | null;
    kcIds: string[];
  } | null;
  kcs: Array<{ id: string; name: string }>;
  tasks: Array<{
    id: string;
    kind: string;
    earlier: boolean;
    statement: string;
    choices: string[] | null;
    correctChoice: number | null;
    steps: unknown;
    solution: string | null;
    finalAnswers: unknown;
    kcIds: string[];
    createdAt: string;
  }>;
  answers: Array<{
    id: string;
    taskId: string;
    choice: number | null;
    text: string | null;
    read: string | null;
    photos: number;
    help: unknown;
    judgement: unknown;
    correction: string | null;
    correctedJudgement: unknown;
    createdAt: string;
  }>;
  results: Array<{
    id: string;
    answerId: string;
    kcId: string;
    verdict: string;
    day: string;
    mistake: string | null;
    disputed: boolean;
    createdAt: string;
  }>;
};

export type SessionBundleInput = {
  caseId: string;
  note: string | null;
  archivedAt: string;
  snapshot: SessionSnapshot;
  materials: ArchivedMaterial[];
  observations: Raw[];
};

/**
 * The session's calls: each model call once that names the session, its
 * chapter or one of its tasks in its metadata, oldest first.
 */
function sessionCalls(observations: Raw[], snapshot: SessionSnapshot): Raw[] {
  const ids = new Set([
    snapshot.session.id,
    ...(snapshot.chapter ? [snapshot.chapter.id] : []),
    ...snapshot.tasks.map((t) => t.id),
  ]);
  const parents = new Set(observations.map((o) => o.parentObservationId));
  return observations
    .filter((o) => !parents.has(o.id))
    .filter((o) =>
      ["sessionId", "chapterId", "taskId"].some((key) => {
        const value = o.metadata?.[key];
        return typeof value === "string" && ids.has(value);
      }),
    )
    .toSorted((a, b) => a.startTime.localeCompare(b.startTime));
}

/** The manifest, `run.json` and `calls.jsonl` of a session. */
export function sessionBundle(input: SessionBundleInput): {
  manifest: Manifest;
  run: object;
  calls: ArchivedCall[];
} {
  const { snapshot } = input;
  const calls = sessionCalls(input.observations, snapshot).map((o) =>
    archivedCall(o, new Map()),
  );
  const manifest = manifestOf(
    {
      ...input,
      course: snapshot.course,
      run: {
        startedAt: utc(snapshot.session.startedAt),
        finishedAt: utc(snapshot.session.finishedAt),
      },
    },
    "session",
    calls,
    0,
  );
  return {
    manifest: { ...manifest, session: { id: snapshot.session.id } },
    run: { session: snapshot },
    calls,
  };
}
