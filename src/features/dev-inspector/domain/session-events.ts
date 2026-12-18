import type { LevelChange } from "@/features/dev-inspector/domain/level-replay";
import type { DevCall } from "@/features/dev-inspector/types";

/** A session as stored, with the KC names its rows show. */
export type SessionData = {
  session: {
    id: string;
    startedAt: string;
    finishedAt: string | null;
    rating: number | null;
    ratingNote: string | null;
    selfRating: string | null;
    question: string | null;
  };
  chapter: {
    id: string;
    status: string;
    version: number;
    text: string;
    previousText: string | null;
    question: string | null;
    reply: string | null;
    createdAt: string;
    updatedAt: string;
    kcIds: string[];
  } | null;
  /** In stored order. */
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
    unsure: string | null;
    createdAt: string;
    kcIds: string[];
  }>;
  answers: Array<{
    id: string;
    taskId: string;
    choice: number | null;
    text: string | null;
    read: string | null;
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
    disputed: boolean;
    mistake: string | null;
    /** How it moved the KC; null when it does not count. */
    change: LevelChange | null;
    createdAt: string;
  }>;
  kcNames: ReadonlyMap<string, string>;
};

type EventKind =
  | "start"
  | "quick"
  | "chapter"
  | "question"
  | "task"
  | "answer"
  | "result"
  | "call"
  | "finish"
  | "rating";

/** One row of the timeline: a line, and the full text it opens to. */
export type SessionEvent = {
  /** Anchor of the row. */
  id: string;
  kind: EventKind;
  time: string;
  summary: string;
  /** The full text, one labelled part each. */
  parts: Array<{ label: string; text: string }>;
  /** Set on a call row: it loads its input and output. */
  call?: DevCall;
};

const clip = (text: string, max = 100) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
};

const json = (value: unknown) =>
  typeof value === "string" ? value : JSON.stringify(value, null, 2);

const state = (s: LevelChange["before"]) =>
  `${s.level.replace("_", " ")}${s.due ? ` (due ${s.due})` : ""}`;

const moved = ({ before, after }: LevelChange) =>
  `${state(before)} → ${state(after)}`;

const part = (label: string, value: unknown) =>
  value == null || value === "" ? [] : [{ label, text: json(value) }];

/**
 * What happened in a session, oldest first: the stored rows, then its calls.
 * Rows of equal time keep that order.
 */
export function sessionEvents(
  data: SessionData,
  calls: readonly DevCall[],
): SessionEvent[] {
  const { session, chapter, kcNames } = data;
  const names = (ids: string[]) =>
    ids.map((id) => kcNames.get(id) ?? id.slice(0, 8)).join(", ") || "no KCs";
  const taskOf = new Map(data.tasks.map((t) => [t.id, t]));
  const answerOf = new Map(data.answers.map((a) => [a.id, a]));
  const events: SessionEvent[] = [
    {
      id: "start",
      kind: "start",
      time: session.startedAt,
      summary: "Session started",
      parts: [
        ...part("Own question", session.question),
        ...part("Self-rating", session.selfRating),
      ],
    },
  ];
  if (chapter) {
    events.push({
      id: `chapter-${chapter.id}`,
      kind: "chapter",
      time: chapter.createdAt,
      summary: `Chapter (${chapter.status}, version ${chapter.version}) on ${names(chapter.kcIds)}`,
      parts: [
        ...part("Text", chapter.text),
        ...part("Text before the last change", chapter.previousText),
      ],
    });
    if (chapter.question) {
      events.push({
        id: `question-${chapter.id}`,
        kind: "question",
        time: chapter.updatedAt,
        summary: `Question about the chapter: ${clip(chapter.question)}`,
        parts: [
          { label: "Question", text: chapter.question },
          ...part("Reply", chapter.reply),
        ],
      });
    }
  }
  for (const t of data.tasks) {
    const quick = t.kind === "quick";
    events.push({
      id: `task-${t.id}`,
      kind: quick ? "quick" : "task",
      time: t.createdAt,
      summary: `${quick ? "Quick question" : `Task (${t.kind})`}${t.earlier ? " from an earlier day" : ""} on ${names(t.kcIds)}: ${clip(t.statement, 70)}`,
      parts: [
        { label: "Statement", text: t.statement },
        ...part(
          "Choices",
          t.choices
            ?.map((c, i) => `${i}${i === t.correctChoice ? " *" : ""} ${c}`)
            .join("\n"),
        ),
        ...part("Steps", t.steps),
        ...part("Solution", t.solution),
        ...part("Final answers", t.finalAnswers),
        ...part("Unsure", t.unsure),
      ],
    });
  }
  for (const a of data.answers) {
    events.push({
      id: `answer-${a.id}`,
      kind: "answer",
      time: a.createdAt,
      summary: `Answer to ${taskOf.get(a.taskId)?.kind === "quick" ? "a quick question" : "a task"}${a.choice != null ? `: choice ${a.choice}` : a.text ? `: ${clip(a.text, 60)}` : ""}`,
      parts: [
        ...part("Choice", a.choice),
        ...part("Text", a.text),
        ...part("Read from the photo", a.read),
        ...part("Help used", a.help),
        ...part("Feedback", a.judgement),
        ...part("Correction", a.correction),
        ...part("Feedback after the correction", a.correctedJudgement),
      ],
    });
  }
  for (const r of data.results) {
    events.push({
      id: `result-${r.id}`,
      kind: "result",
      time: r.createdAt,
      summary: `Result ${kcNames.get(r.kcId) ?? r.kcId.slice(0, 8)}: ${r.verdict}${r.disputed ? " (disputed)" : ""}${r.change ? ` · ${moved(r.change)}` : ""}`,
      parts: [
        ...part("Mistake", r.mistake),
        ...part("Answer", answerOf.get(r.answerId)?.text),
      ],
    });
  }
  if (session.finishedAt) {
    events.push({
      id: "finish",
      kind: "finish",
      time: session.finishedAt,
      summary: "Session finished",
      parts: [],
    });
    if (session.rating) {
      events.push({
        id: "rating",
        kind: "rating",
        time: session.finishedAt,
        summary: `Rated ${session.rating}/5${session.ratingNote ? `: ${clip(session.ratingNote)}` : ""}`,
        parts: part("Note", session.ratingNote),
      });
    }
  }
  for (const call of calls) {
    events.push({
      id: `call-${call.id}`,
      kind: "call",
      time: call.startTime,
      summary: `Call ${call.name}${call.level === "ERROR" ? " (failed)" : ""} · ${call.model ?? "?"} · ${call.cost === null ? "–" : `$${call.cost.toFixed(4)}`}`,
      parts: call.statusMessage
        ? [{ label: "Status", text: call.statusMessage }]
        : [],
      call,
    });
  }
  return events.toSorted((a, b) => Date.parse(a.time) - Date.parse(b.time));
}
