import type { ArchivedCall } from "./archive-bundle";
import type { SessionSnapshot } from "./session-bundle";

/**
 * How `pnpm case` shows a `session` case (docs/agents/cases.md): the whole
 * session as text (`show`), the spots worth a look (`scan`), the order of
 * events with the model calls (`trace`) and the cards a blind Student
 * answers from (`cards`). Pure functions of the archived session.
 */

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max)}… (${text.length} chars)` : text;

const json = (value: unknown) =>
  value == null ? "none" : JSON.stringify(value);

const kcName = (s: SessionSnapshot, id: string) =>
  s.kcs.find((k) => k.id === id)?.name ?? id.slice(0, 8);

const seconds = (c: ArchivedCall) =>
  c.endTime
    ? ((Date.parse(c.endTime) - Date.parse(c.startTime)) / 1000).toFixed(1)
    : "?";

const callLine = (c: ArchivedCall) =>
  `${c.id.slice(0, 8)} ${c.traceName} · ${c.model ?? "?"} · ${seconds(c)} s · $${(c.cost ?? 0).toFixed(4)} · ${c.level}${c.statusMessage ? ` ${c.statusMessage}` : ""}`;

/** The task's answers, each with its results. */
const answersOf = (s: SessionSnapshot, taskId: string) =>
  s.answers.filter((a) => a.taskId === taskId);

function taskLines(s: SessionSnapshot): string[] {
  return s.tasks.flatMap((t, i) => [
    `task ${i + 1} ${t.id.slice(0, 8)} · ${t.kind}${t.earlier ? " · from an earlier day" : ""} · KCs: ${t.kcIds.map((k) => kcName(s, k)).join(", ") || "none"}`,
    `  ${clip(t.statement, 600)}`,
    ...(t.choices
      ? [
          `  choices: ${t.choices.map((c, k) => `${k}${k === t.correctChoice ? "*" : ""} ${c}`).join(" | ")}`,
        ]
      : []),
    ...(t.steps ? [`  steps: ${clip(json(t.steps), 800)}`] : []),
    ...(t.solution ? [`  solution: ${clip(t.solution, 600)}`] : []),
    ...answersOf(s, t.id).flatMap((a) => [
      `  answer ${a.id.slice(0, 8)}${a.choice != null ? ` · choice ${a.choice}` : ""}${a.photos ? ` · ${a.photos} photo(s)` : ""}`,
      ...(a.text ? [`    text: ${clip(a.text, 600)}`] : []),
      ...(a.read ? [`    read from photo: ${clip(a.read, 600)}`] : []),
      ...(a.help ? [`    help: ${clip(json(a.help), 600)}`] : []),
      ...(a.judgement
        ? [`    judgement: ${clip(json(a.judgement), 800)}`]
        : []),
      ...(a.correction ? [`    correction: ${clip(a.correction, 600)}`] : []),
      ...(a.correctedJudgement
        ? [`    after correction: ${clip(json(a.correctedJudgement), 800)}`]
        : []),
      ...s.results
        .filter((r) => r.answerId === a.id)
        .map(
          (r) =>
            `    result ${kcName(s, r.kcId)}: ${r.verdict}${r.disputed ? " (disputed)" : ""}${r.mistake ? ` — ${r.mistake}` : ""}`,
        ),
    ]),
  ]);
}

/** The session as text. */
export function showSession(
  s: SessionSnapshot,
  calls: ArchivedCall[],
  full = false,
): string {
  const { session, chapter } = s;
  return [
    `session ${session.id} · ${s.course.name} · started ${session.startedAt} (day ${session.startedOn}) · ${session.finishedAt ? `finished ${session.finishedAt}` : "open"}`,
    ...(session.selfRating ? [`self rating: ${session.selfRating}`] : []),
    ...(session.question ? [`own question: ${session.question}`] : []),
    ...(session.rating
      ? [
          `rating: ${session.rating}/5${session.ratingNote ? ` — ${session.ratingNote}` : ""}`,
        ]
      : []),
    "",
    "== chapter ==",
    ...(chapter
      ? [
          `${chapter.id} · ${chapter.status} · version ${chapter.version} · KCs: ${chapter.kcIds.map((k) => kcName(s, k)).join(", ")}`,
          full ? chapter.text : clip(chapter.text, 1500),
          ...(chapter.question
            ? [
                `last question: ${chapter.question}`,
                `reply: ${chapter.reply ?? "none"}`,
              ]
            : []),
          ...(chapter.previousText
            ? [
                "text before the last change:",
                full ? chapter.previousText : clip(chapter.previousText, 800),
              ]
            : []),
        ]
      : ["none"]),
    "",
    "== tasks ==",
    ...(s.tasks.length ? taskLines(s) : ["none"]),
    "",
    "== calls ==",
    ...(calls.length ? calls.map(callLine) : ["none"]),
  ].join("\n");
}

/** The spots of a session worth a look, one line each. */
export function scanSession(
  s: SessionSnapshot,
  calls: ArchivedCall[],
): string[] {
  const lines: string[] = [];
  const { chapter } = s;
  if (chapter && ["failed", "unchecked"].includes(chapter.status))
    lines.push(`chapter ${chapter.id.slice(0, 8)} is ${chapter.status}`);
  if (!chapter && s.session.finishedAt && s.tasks.length > 0)
    lines.push("a session without a chapter finished");
  for (const c of calls)
    if (c.level === "ERROR" || c.level === "WARNING")
      lines.push(`call ${callLine(c)}`);
  for (const c of calls)
    if (c.output == null || c.output === "")
      lines.push(`call ${c.id.slice(0, 8)} ${c.traceName} has no answer`);
  for (const t of s.tasks) {
    const label = `task ${t.id.slice(0, 8)} (${t.kind})`;
    const answers = answersOf(s, t.id);
    if (t.kind !== "quick" && !t.steps)
      lines.push(`${label} has no steps: it could not be judged`);
    if (answers.length === 0 && s.session.finishedAt)
      lines.push(`${label} was never answered, and the session finished`);
    for (const a of answers) {
      const results = s.results.filter((r) => r.answerId === a.id);
      if (t.kind !== "quick" && results.length === 0)
        lines.push(`${label}: answer ${a.id.slice(0, 8)} has no results`);
      for (const r of results) {
        if (r.disputed)
          lines.push(
            `${label}: "That's not right" on ${kcName(s, r.kcId)} (${r.verdict})`,
          );
        if (r.verdict === "untestable" || r.verdict === "open")
          lines.push(`${label}: ${kcName(s, r.kcId)} stays ${r.verdict}`);
      }
      if (a.correction && !a.correctedJudgement)
        lines.push(`${label}: a correction was sent and not judged`);
    }
  }
  const wrong = s.results.filter((r) => r.verdict === "wrong").length;
  if (s.results.length > 0 && wrong / s.results.length > 0.5)
    lines.push(`${wrong} of ${s.results.length} results are wrong`);
  if (s.session.rating && s.session.rating <= 2)
    lines.push(
      `rated ${s.session.rating}/5${s.session.ratingNote ? `: ${s.session.ratingNote}` : ""}`,
    );
  return lines.length ? lines : ["nothing suspect"];
}

type Event = { time: string; text: string };

/** What happened in the session, oldest first. */
function sessionEvents(s: SessionSnapshot, calls: ArchivedCall[]): Event[] {
  const events: Event[] = [
    { time: s.session.startedAt, text: "session started" },
    ...calls.map((c) => ({ time: c.startTime, text: `call ${callLine(c)}` })),
    ...s.tasks.map((t) => ({
      time: t.createdAt,
      text: `task ${t.id.slice(0, 8)} (${t.kind}) made: ${clip(t.statement, 80)}`,
    })),
    ...s.answers.map((a) => ({
      time: a.createdAt,
      text: `answer ${a.id.slice(0, 8)} to task ${a.taskId.slice(0, 8)}`,
    })),
    ...s.results.map((r) => ({
      time: r.createdAt,
      text: `result ${kcName(s, r.kcId)}: ${r.verdict}`,
    })),
  ];
  if (s.session.finishedAt)
    events.push({ time: s.session.finishedAt, text: "session finished" });
  return events.toSorted(
    (a, b) => Date.parse(a.time) - Date.parse(b.time) || 0,
  );
}

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The order of events, as text or as a standalone HTML page. */
export function traceSession(
  s: SessionSnapshot,
  calls: ArchivedCall[],
  html: boolean,
): string {
  const events = sessionEvents(s, calls);
  const cost = calls.reduce((sum, c) => sum + (c.cost ?? 0), 0);
  const total = `${calls.length} calls · $${cost.toFixed(4)}`;
  if (!html)
    return [...events.map((e) => `${e.time}  ${e.text}`), "", total].join("\n");
  return [
    "<!doctype html><meta charset=utf-8>",
    `<title>session ${escape(s.session.id)}</title>`,
    "<style>body{font:14px system-ui;margin:2em}td{padding:2px 12px 2px 0;vertical-align:top}</style>",
    `<h1>Session ${escape(s.session.id)}</h1><p>${escape(total)}</p><table>`,
    ...events.map(
      (e) => `<tr><td>${escape(e.time)}</td><td>${escape(e.text)}</td></tr>`,
    ),
    "</table>",
  ].join("\n");
}

/**
 * The cards a blind Student answers from: the chapter as the Student read it
 * and each task's statement and choices, with no solution, steps, right choice
 * or answer.
 */
export function cardsSession(s: SessionSnapshot): string {
  return [
    `# Session ${s.session.id}`,
    "",
    "## Chapter",
    s.chapter?.text ?? "(no chapter)",
    "",
    "## Tasks",
    ...s.tasks.flatMap((t, i) => [
      `### Task ${i + 1} (${t.kind}) — KCs: ${t.kcIds.map((k) => kcName(s, k)).join(", ")}`,
      t.statement,
      ...(t.choices ? t.choices.map((c, k) => `- (${k}) ${c}`) : []),
      "",
    ]),
  ].join("\n");
}
