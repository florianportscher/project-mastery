import type { ArchivedCall, Manifest } from "./archive-bundle";

/**
 * What `case show` and `case scan` read of an archived Chat: its messages as
 * stored (tool parts, a Student message's `answer` or `move`, a reply's
 * `tutor_context`) and the model calls behind each reply. Pure.
 */

export type UiPart = {
  type: string;
  text?: string;
  input?: unknown;
  output?: unknown;
  state?: string;
  errorText?: string;
  toolCallId?: string;
};
export type UiMessage = {
  role: string;
  created_at: string;
  parts?: UiPart[];
  answer?: unknown;
  move?: { kind?: string } | null;
  tutor_context?: {
    session?: { startedAt?: string; plannedMinutes?: number | null };
  } | null;
};
type CallRef = Pick<ArchivedCall, "id" | "traceName" | "startTime">;

/**
 * The fixed messages the Chat's buttons send (src/features/study/domain/
 * today-messages.ts; tools/ does not import from src).
 */
const BUTTON_TEXTS = new Set([
  "Let's start.",
  "Let's review.",
  "Exam problems please.",
  "Explain it differently.",
  "Show me an example.",
  "I know this, test me.",
  "Let's wrap up.",
  "Let's go through my mock exam.",
]);

export const short = (id: string) => id.slice(0, 8);

/**
 * Per message, the ids of the chat-reply calls that made it (empty for a
 * Student's message): the calls made after the Student's message and before
 * the next one.
 */
export function replyCallIds(
  messages: UiMessage[],
  calls: CallRef[],
): string[][] {
  const replyCalls = calls.filter((c) => c.traceName === "chat-reply");
  const userTimes = messages
    .filter((m) => m.role === "user")
    .map((m) => Date.parse(m.created_at));
  return messages.map((message) => {
    if (message.role === "user") return [];
    const at = Date.parse(message.created_at);
    const from = Math.max(...userTimes.filter((t) => t <= at), 0);
    return replyCalls
      .filter((c) => {
        const t = Date.parse(c.startTime);
        return (
          t >= from &&
          t <= at + 5 * 60_000 &&
          !userTimes.some((u) => u > from && u <= t)
        );
      })
      .map((c) => c.id);
  });
}

type Tool = { name: string; part: UiPart; step: number };

/** A reply's tool calls, each with the step (1-based) it was made in. */
function toolsOf(message: UiMessage): Tool[] {
  let step = 1;
  let seenStart = false;
  const tools: Tool[] = [];
  for (const part of message.parts ?? []) {
    if (part.type === "step-start") {
      if (seenStart) step++;
      seenStart = true;
    } else if (part.type.startsWith("tool-"))
      tools.push({ name: part.type.slice(5), part, step });
  }
  return tools;
}

const stepsOf = (message: UiMessage) =>
  (message.parts ?? []).filter((p) => p.type === "step-start").length;

/** Sentences in a text: runs ending in . ! or ? before a space or the end. */
export const sentenceCount = (text: string) =>
  text.split(/[.!?]+(?:\s+|$)/).filter((s) => s.trim()).length;

const median = (values: number[]) => {
  if (values.length === 0) return 0;
  const sorted = values.toSorted((a, b) => a - b);
  const mid = sorted.length / 2;
  return sorted.length % 2
    ? sorted[Math.floor(mid)]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

type Counts = Record<string, number>;
const bump = (counts: Counts, key: string) => {
  counts[key] = (counts[key] ?? 0) + 1;
};
const countText = (counts: Counts, order: string[] = []) => {
  const keys = [
    ...order,
    ...Object.keys(counts).filter((k) => !order.includes(k)),
  ];
  const shown = keys.filter((k) => counts[k]).map((k) => `${k} ${counts[k]}`);
  return shown.length ? shown.join(", ") : "0";
};

export type ChatFacts = {
  commit: string;
  model: string;
  minutes: string;
  students: Counts;
  typedWithoutQuestion: number;
  replies: number;
  endedOnText: string[];
  allSteps: string[];
  refused: Counts;
  refusedCalls: string[];
  firstStepQuestions: number;
  laterStepQuestions: number;
  parts: number[];
  sentences: number[];
  verdicts: Counts;
  hints: number;
  solutions: number;
  inputFirst: number | null;
  inputMax: number | null;
  cost: number;
};

/** The numbers `case scan` compares, read from one Chat case. */
export function chatFacts(
  manifest: Pick<Manifest, "appCommits" | "models" | "cost">,
  messages: UiMessage[],
  calls: Array<CallRef & { usage?: Record<string, unknown>; output?: unknown }>,
): ChatFacts {
  const ids = replyCallIds(messages, calls);
  const facts: ChatFacts = {
    commit: manifest.appCommits.join(", ") || "unknown",
    model: manifest.models.join(", ") || "unknown",
    minutes: "unknown",
    students: {},
    typedWithoutQuestion: 0,
    replies: 0,
    endedOnText: [],
    allSteps: [],
    refused: {},
    refusedCalls: [],
    firstStepQuestions: 0,
    laterStepQuestions: 0,
    parts: [],
    sentences: [],
    verdicts: {},
    hints: 0,
    solutions: 0,
    inputFirst: null,
    inputMax: null,
    cost: manifest.cost,
  };
  let open = false;
  messages.forEach((message, index) => {
    if (message.role === "user") {
      const text = (message.parts ?? []).map((p) => p.text ?? "").join("");
      const move = message.move?.kind;
      if (message.answer) {
        bump(facts.students, "Submit");
        open = false;
      } else if (move === "hint") {
        bump(facts.students, "Hint");
        facts.hints++;
      } else if (move === "solution") {
        bump(facts.students, "Show the solution");
        facts.solutions++;
      } else if (BUTTON_TEXTS.has(text)) bump(facts.students, "button");
      else {
        bump(facts.students, "typed");
        if (!open) facts.typedWithoutQuestion++;
      }
      return;
    }
    facts.replies++;
    const tools = toolsOf(message);
    const reply = ids[index]!.map(short).join(" ") || "none";
    const steps = stepsOf(message);
    const lastStep = Math.max(steps, 1);
    const ends = tools.some(
      (t) =>
        ["ask", "showReading"].includes(t.name) &&
        t.part.state === "output-available",
    );
    if (steps >= 2 && !ends && !tools.some((t) => t.step === lastStep))
      facts.endedOnText.push(reply);
    if (steps >= 5) facts.allSteps.push(reply);
    for (const { name, part, step } of tools) {
      const ok = part.state === "output-available";
      if (part.state === "output-error") {
        bump(facts.refused, name);
        const call = calls.find(
          (c) =>
            part.toolCallId &&
            JSON.stringify(c.output).includes(part.toolCallId),
        );
        facts.refusedCalls.push(`${name} ${call ? short(call.id) : reply}`);
      }
      if (!ok) continue;
      const input = (part.input ?? {}) as Record<string, unknown>;
      const output = (part.output ?? {}) as Record<string, unknown>;
      if (name === "ask") {
        open = true;
        if (step === 1) facts.firstStepQuestions++;
        else facts.laterStepQuestions++;
        const asked = Array.isArray(input.parts)
          ? (input.parts as Array<{ prompt?: string }>).map((p) => p.prompt)
          : [input.prompt];
        facts.parts.push(asked.length);
        for (const prompt of asked)
          facts.sentences.push(sentenceCount(String(prompt ?? "")));
      } else if (name === "closeQuestion") open = false;
      else if (name === "grade") {
        open = false;
        const results = Array.isArray(output.parts)
          ? output.parts
          : Array.isArray(output.kcs)
            ? output.kcs
            : [];
        for (const r of results as Array<{ result?: string }>)
          if (r.result) bump(facts.verdicts, r.result);
      }
    }
  });

  const replyCalls = calls.filter((c) => c.traceName === "chat-reply");
  const inputs = replyCalls.map((c) => Number(c.usage?.input ?? 0));
  facts.inputFirst = inputs[0] ?? null;
  facts.inputMax = inputs.length ? Math.max(...inputs) : null;

  const session = messages.findLast((m) => m.tutor_context)?.tutor_context
    ?.session;
  const end = messages.at(-1)?.created_at;
  if (session?.startedAt && end) {
    const used = Math.round(
      (Date.parse(end) - Date.parse(session.startedAt)) / 60_000,
    );
    facts.minutes = `${session.plannedMinutes ?? "open"} planned, ${used} used`;
  }
  return facts;
}

/**
 * The numbers of Chat cases side by side, one column per case, then the
 * call ids behind each problem count.
 */
export function scanTable(cases: Array<[string, ChatFacts]>): string {
  const count = (list: string[]) => String(list.length);
  const rows: Array<[string, (f: ChatFacts) => string]> = [
    ["app commit", (f) => f.commit],
    ["model", (f) => f.model],
    ["minutes", (f) => f.minutes],
    [
      "Student messages",
      (f) =>
        countText(f.students, [
          "Submit",
          "Hint",
          "Show the solution",
          "button",
          "typed",
        ]),
    ],
    ["typed with no Question open", (f) => String(f.typedWithoutQuestion)],
    ["replies", (f) => String(f.replies)],
    ["ended on text after a tool step", (f) => count(f.endedOnText)],
    ["used all 5 steps", (f) => count(f.allSteps)],
    ["refused tool calls", (f) => countText(f.refused)],
    ["Questions in a reply's first step", (f) => String(f.firstStepQuestions)],
    ["Questions in a later step", (f) => String(f.laterStepQuestions)],
    [
      "parts per Question (median, max)",
      (f) =>
        f.parts.length
          ? `${median(f.parts)}, ${Math.max(...f.parts)}`
          : "no Questions",
    ],
    [
      "sentences per part prompt (median, max)",
      (f) =>
        f.sentences.length
          ? `${median(f.sentences)}, ${Math.max(...f.sentences)}`
          : "no Questions",
    ],
    [
      "part verdicts",
      (f) => countText(f.verdicts, ["full", "partial", "wrong", "unanswered"]),
    ],
    ["hints", (f) => String(f.hints)],
    ["shown solutions", (f) => String(f.solutions)],
    [
      "input tokens per step (first, max)",
      (f) => (f.inputFirst === null ? "-" : `${f.inputFirst}, ${f.inputMax}`),
    ],
    ["cost", (f) => `$${f.cost.toFixed(4)}`],
  ];
  const cells = [
    ["", ...cases.map(([id]) => id)],
    ...rows.map(([label, value]) => [
      label,
      ...cases.map(([, facts]) => value(facts)),
    ]),
  ];
  const widths = cells[0]!.map((_, col) =>
    Math.max(...cells.map((row) => row[col]!.length)),
  );
  const table = cells.map((row) =>
    row
      .map((cell, col) => cell.padEnd(widths[col]!))
      .join("  ")
      .trimEnd(),
  );
  const behind = cases.flatMap(([id, f]) =>
    (
      [
        ["ended on text", f.endedOnText],
        ["used all 5 steps", f.allSteps],
        ["refused", f.refusedCalls],
      ] as const
    )
      .filter(([, list]) => list.length)
      .map(([label, list]) => `${id} ${label}: ${list.join("; ")}`),
  );
  return [...table, ...(behind.length ? ["", "Calls:", ...behind] : [])].join(
    "\n",
  );
}
