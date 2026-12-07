import { type ArchivedCall, asJson } from "./archive-bundle";
import { AgentError } from "./config";
import {
  type CallCost,
  type Category,
  callCost,
  inputRates,
  type Segment,
  sumSegments,
} from "./case-trace-cost";
import { short } from "./inspect";

/**
 * `pnpm case trace <caseId> [--html]`: a Chat's model calls for a human
 * reading the prompts. Each chat-reply call resends the system prompt and the
 * whole history, so a step shows only the messages added since the call
 * before it (the Student's new message with its tutor context, or the last
 * step's tool results) and its answer, and names the earlier messages that
 * are sent differently now. The system prompt shows once, and again only when
 * it changes.
 */

export type GenAiPart = {
  type: string;
  id?: string;
  content?: unknown;
  name?: string;
  arguments?: unknown;
  response?: unknown;
};
export type GenAiMessage = {
  role: string;
  content?: unknown;
  parts?: GenAiPart[];
};

/** A call's input as archived: its messages, the system prompt first, and its tools. */
export function inputOf(c: ArchivedCall): {
  messages: GenAiMessage[];
  tools: unknown[];
} {
  const input = asJson(c.input) as
    GenAiMessage[] | { messages?: GenAiMessage[]; tools?: unknown[] };
  return Array.isArray(input)
    ? { messages: input, tools: [] }
    : { messages: input?.messages ?? [], tools: input?.tools ?? [] };
}

/** A chat-reply call's request as `pnpm replay --request` reads it. */
export function requestOf(c: ArchivedCall): ReturnType<typeof inputOf> {
  if (c.traceName !== "chat-reply")
    throw new AgentError(
      `--request covers chat-reply calls, not ${c.traceName}.`,
    );
  return inputOf(c);
}

/** `value` as JSON with sorted keys, so a re-serialized message compares equal. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).toSorted(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );

/** Why an earlier message is sent differently (`modelHistory`, tutor context). */
const CHANGE: Record<string, string> = {
  user: "Student; its tutor context dropped",
  tool: "tool result; now its step summary",
};

type Usage = { input: number; cached: number; output: number; cost: number };

type TraceStep =
  | { kind: "side"; call: ArchivedCall; usage: Usage }
  | {
      kind: "step";
      call: ArchivedCall;
      usage: Usage;
      reply: number;
      step: number;
      inputMessages: number;
      repeated: number;
      changed: string[];
      /** The system prompt, when it is new or changed. */
      system?: { text: string; changed: boolean };
      /** The tool definitions, when they are new or changed. */
      tools?: { list: unknown[]; changed: boolean };
      cost: CallCost;
      /** Messages added since the call before, without the previous answer. */
      added: GenAiMessage[];
      answer: GenAiMessage[];
    };

function usageOf(c: ArchivedCall): Usage {
  const u = c.usage as {
    input?: number;
    input_cached_tokens?: number;
    output?: number;
  };
  return {
    input: u.input ?? 0,
    cached: u.input_cached_tokens ?? 0,
    output: u.output ?? 0,
    cost: c.cost ?? 0,
  };
}

/** The calls in time order, each chat-reply call as a step of its reply. */
function traceSteps(calls: ArchivedCall[]): TraceStep[] {
  let previous: GenAiMessage[] = [];
  let system: string | undefined;
  let tools: string | undefined;
  const rates = inputRates(calls.filter((c) => c.traceName === "chat-reply"));
  let reply = 0;
  let step = 0;
  return calls
    .toSorted((a, b) => a.startTime.localeCompare(b.startTime))
    .map((call): TraceStep => {
      const usage = usageOf(call);
      if (call.traceName !== "chat-reply") return { kind: "side", call, usage };
      const request = inputOf(call);
      const { messages } = request;
      const [first, ...history] = messages;
      const prompt =
        first?.role === "system" && typeof first.content === "string"
          ? first.content
          : undefined;
      const rest = prompt === undefined ? messages : history;
      const added = rest.slice(previous.length);
      const changed = previous.flatMap((m, i) => {
        const before = canonical(m);
        const now = canonical(rest[i]);
        return before === now
          ? []
          : [
              `message ${i + 1} (${CHANGE[m.role] ?? m.role}) ${before.length} → ${now.length} chars`,
            ];
      });
      if (added.some((m) => m.role === "user") || reply === 0) {
        reply += 1;
        step = 0;
      }
      step += 1;
      const newSystem =
        prompt !== undefined && prompt !== system
          ? { text: prompt, changed: system !== undefined }
          : undefined;
      if (prompt !== undefined) system = prompt;
      const toolsJson = JSON.stringify(request.tools);
      const newTools =
        request.tools.length && toolsJson !== tools
          ? { list: request.tools, changed: tools !== undefined }
          : undefined;
      tools = toolsJson;
      const output = asJson(call.output);
      const answer = Array.isArray(output) ? (output as GenAiMessage[]) : [];
      const cost = callCost(
        call,
        inputParts(prompt, toolsJson, rest.slice(0, previous.length), added),
        visibleChars(answer),
        rates.get(call.model ?? "?"),
      );
      previous = [...rest];
      return {
        kind: "step",
        call,
        usage,
        reply,
        step,
        inputMessages: rest.length,
        repeated: rest.length - added.length,
        changed,
        system: newSystem,
        tools: newTools,
        cost,
        added: added.filter((m) => m.role !== "assistant"),
        answer,
      };
    });
}

/** The tutor context code puts in a Student message; its text in group 1. */
const TUTOR_CONTEXT = /<tutor-context>([\s\S]*?)<\/tutor-context>/;
/** A Student message's own text, its tutor context left out. */
const ownText = (text: string) => text.replace(TUTOR_CONTEXT, "").trim();

/** The characters of each part of a call's input, in prompt order. */
function inputParts(
  prompt: string | undefined,
  toolsJson: string,
  repeated: GenAiMessage[],
  added: GenAiMessage[],
): Array<{ category: Category; chars: number }> {
  const size = (ms: GenAiMessage[]) =>
    ms.length ? JSON.stringify(ms).length : 0;
  let context = 0;
  let student = 0;
  for (const m of added.filter((x) => x.role === "user"))
    for (const p of partsOf(m)) {
      const text = String(p.content ?? "");
      const inBlocks = (
        text.match(new RegExp(TUTOR_CONTEXT, "g")) ?? []
      ).reduce((sum, b) => sum + b.length, 0);
      context += inBlocks;
      student += text.length - inBlocks;
    }
  const parts: Array<{ category: Category; chars: number }> = [
    { category: "system prompt", chars: prompt?.length ?? 0 },
    { category: "tool definitions", chars: toolsJson.length },
    { category: "history (repeated)", chars: size(repeated) },
    {
      category: "tool results",
      chars: size(added.filter((m) => m.role !== "user")),
    },
    { category: "tutor context", chars: context },
    { category: "Student message", chars: student },
  ];
  return parts.filter((p) => p.chars > 0);
}

/** The characters of an answer's text and tool calls, reasoning left out. */
function visibleChars(answer: GenAiMessage[]): number {
  return answer
    .flatMap(partsOf)
    .filter((p) => p.type !== "reasoning")
    .reduce(
      (sum, p) =>
        sum +
        (p.type === "tool_call"
          ? JSON.stringify(p.arguments ?? {}).length + (p.name?.length ?? 0)
          : String(p.content ?? "").length),
      0,
    );
}

export const partsOf = (m: GenAiMessage): GenAiPart[] =>
  m.parts ?? [{ type: "text", content: m.content }];
const time = (c: ArchivedCall) => c.startTime.slice(11, 19);
/** US dollars as US cents, with three significant digits (2.44¢, 0.132¢). */
const cents = (dollars: number) => {
  const c = dollars * 100;
  const digits = c >= 10 ? 1 : c >= 1 ? 2 : 3;
  return `${c.toFixed(digits)}¢`;
};
const usageText = (u: Usage) =>
  `${u.input}${u.cached ? ` (+${u.cached} cached)` : ""} in, ${u.output} out, ${cents(u.cost)}`;

/** A call's arguments as JSON, with a string `leadIn` and `prompt` as text below it, line breaks kept. */
function callText(args: unknown): string {
  const input = asJson(args);
  if (!input || typeof input !== "object" || Array.isArray(input))
    return JSON.stringify(args);
  const { leadIn, prompt, ...rest } = input as Record<string, unknown>;
  const prose = [
    ["leadIn", leadIn],
    ["prompt", prompt],
  ].flatMap(([key, text]) =>
    typeof text === "string" ? [`\n${key}:\n${text.replace(/^/gm, "  ")}`] : [],
  );
  const others = {
    ...rest,
    ...(typeof leadIn === "string" || leadIn === undefined ? {} : { leadIn }),
    ...(typeof prompt === "string" || prompt === undefined ? {} : { prompt }),
  };
  return JSON.stringify(others) + prose.join("");
}

function partText(part: GenAiPart): string {
  if (part.type === "text") return String(part.content ?? "");
  if (part.type === "reasoning")
    return `(reasoning) ${String(part.content ?? "")}`;
  if (part.type === "tool_call")
    return `[call ${part.name}] ${callText(part.arguments)}`;
  if (part.type === "tool_call_response")
    return `[result] ${JSON.stringify(part.response)}`;
  return `[${part.type}] ${JSON.stringify(part)}`;
}

/** The trace as plain text. */
export function trace(caseId: string, calls: ArchivedCall[]): string[] {
  const lines = [
    `case ${caseId} · trace · each call shows only what is new since the call before it`,
  ];
  for (const s of traceSteps(calls)) {
    const c = s.call;
    if (s.kind === "side") {
      lines.push(
        "",
        `##### ${time(c)} ${c.traceName} ${short(c.id)} · ${usageText(s.usage)} · a side call, outside the tutor's history`,
      );
      continue;
    }
    lines.push(
      "",
      `${s.step === 1 ? "=".repeat(70) + "\n" : ""}##### ${time(c)} reply ${s.reply}, step ${s.step} · call ${short(c.id)} · ${c.model ?? "?"} · ${usageText(s.usage)}${c.level === "DEFAULT" ? "" : ` · ${c.level} ${c.statusMessage ?? ""}`}`,
      `(input: system prompt + ${s.inputMessages} messages; ${s.repeated} repeated from the call before)`,
      ...(s.changed.length
        ? [
            `(sent differently than in the call before: ${s.changed.join(", ")})`,
          ]
        : []),
    );
    if (s.system)
      lines.push(
        `--- system prompt${s.system.changed ? " (changed)" : ""} (${s.system.text.length} chars)`,
        s.system.text,
      );
    lines.push(
      `(cost: in ${cents(s.cost.input)} ≈ ${s.cost.segments
        .filter(
          (x) =>
            x.category !== "reasoning" &&
            x.category !== "answer text and tool calls",
        )
        .map((x) => `${x.category} ${cents(x.cost)}`)
        .join(
          ", ",
        )}; out ${cents(s.cost.output)}, ${s.cost.reasoningRecorded ? "" : "≈"}${Math.round(s.cost.reasoningTokens)} reasoning tokens)`,
    );
    for (const m of s.added)
      lines.push(`--- new ${m.role}`, ...partsOf(m).map(partText));
    lines.push("=== answer");
    for (const m of s.answer) lines.push(...partsOf(m).map(partText));
  }
  return lines;
}

const esc = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!,
  );

/** A JSON value as nested fields, strings with their line breaks. */
function jsonHtml(value: unknown): string {
  if (value === null || value === undefined)
    return `<span class="null">null</span>`;
  if (typeof value === "string")
    return `<span class="str">${esc(value)}</span>`;
  if (typeof value !== "object")
    return `<span class="num">${esc(String(value))}</span>`;
  const entries = Array.isArray(value)
    ? value.map((v, i) => [String(i + 1), v] as const)
    : Object.entries(value);
  if (entries.length === 0)
    return `<span class="null">${Array.isArray(value) ? "[]" : "{}"}</span>`;
  return `<dl class="${Array.isArray(value) ? "arr" : "obj"}">${entries
    .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${jsonHtml(v)}</dd>`)
    .join("")}</dl>`;
}

const details = (summary: string, body: string, open = false) =>
  `<details${open ? " open" : ""}><summary>${summary}</summary>${body}</details>`;

const chars = (n: number) => `${n.toLocaleString("en")} chars`;

/** A Student message: the tutor context folded, the Student's own text shown. */
function userHtml(text: string): string {
  const match = TUTOR_CONTEXT.exec(text);
  if (!match) return `<div class="said">${esc(text)}</div>`;
  return (
    details(
      `tutor context <span class="dim">(${chars(match[1]!.length)}, written by code)</span>`,
      `<pre>${esc(match[1]!.trim())}</pre>`,
    ) + `<div class="said">${esc(ownText(text))}</div>`
  );
}

/** One part of a message, with the names of earlier tool calls by id. */
function partHtml(part: GenAiPart, names: Map<string, string>): string {
  const text = String(part.content ?? "");
  switch (part.type) {
    case "text":
      return `<div class="text">${esc(text)}</div>`;
    case "reasoning":
      return text.trim()
        ? details(
            `reasoning <span class="dim">(${chars(text.length)})</span>`,
            `<pre>${esc(text)}</pre>`,
          )
        : "";
    case "tool_call":
      if (part.id && part.name) names.set(part.id, part.name);
      return `<div class="call"><div class="tool">→ ${esc(part.name ?? "?")}</div>${jsonHtml(asJson(part.arguments))}</div>`;
    case "tool_call_response": {
      const response = asJson(part.response);
      const size = JSON.stringify(response)?.length ?? 0;
      const name = (part.id && names.get(part.id)) ?? "tool";
      return details(
        `result of <b>${esc(name)}</b> <span class="dim">(${chars(size)})</span>`,
        jsonHtml(response),
        size < 400,
      );
    }
    default:
      return `<pre>${esc(JSON.stringify(part, null, 2))}</pre>`;
  }
}

const CSS = `
:root{--bg:#fafaf9;--fg:#1c1917;--dim:#78716c;--line:#e7e5e4;--card:#fff;
--sys:#f5f3ff;--sysb:#8b5cf6;--user:#eff6ff;--userb:#3b82f6;--tool:#fffbeb;--toolb:#f59e0b;
--ans:#f0fdf4;--ansb:#22c55e;--err:#fef2f2;--errb:#ef4444}
@media (prefers-color-scheme:dark){:root{--bg:#1c1917;--fg:#f5f5f4;--dim:#a8a29e;--line:#44403c;--card:#292524;
--sys:#2e1065;--user:#172554;--tool:#422006;--ans:#052e16;--err:#450a0a}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.5 system-ui,sans-serif}
nav{position:fixed;top:0;left:0;bottom:0;width:220px;overflow:auto;padding:16px;border-right:1px solid var(--line);background:var(--card)}
nav a{display:block;color:inherit;text-decoration:none;padding:3px 6px;border-radius:4px;font-size:13px}
nav a:hover{background:var(--line)}
main{margin-left:220px;padding:24px 32px;max-width:1100px}
h1{font-size:22px;margin:0 0 4px}
h2{font-size:18px;margin:40px 0 8px;padding-top:12px;border-top:2px solid var(--line)}
h3{font-size:14px;margin:20px 0 6px;display:flex;gap:8px;flex-wrap:wrap;align-items:baseline}
.badge{font:12px ui-monospace,monospace;background:var(--line);border-radius:4px;padding:1px 6px;font-weight:normal}
.dim{color:var(--dim);font-weight:normal}
.note{color:var(--dim);font-size:12px;margin:2px 0}
.msg{border-left:4px solid;border-radius:6px;padding:8px 12px;margin:8px 0;background:var(--card)}
.msg>.role{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--dim);margin-bottom:4px}
.system{background:var(--sys);border-color:var(--sysb)}
.user{background:var(--user);border-color:var(--userb)}
.tool-msg{background:var(--tool);border-color:var(--toolb)}
.answer{background:var(--ans);border-color:var(--ansb)}
.error{background:var(--err);border-color:var(--errb)}
.side{color:var(--dim);font-size:13px;margin:16px 0}
.said,.text,.str{white-space:pre-wrap}
.said{font-size:15px}
pre{white-space:pre-wrap;font:12.5px/1.45 ui-monospace,monospace;margin:6px 0}
details{margin:4px 0}
summary{cursor:pointer;font-size:13px}
.call{margin:6px 0}
.tool{font:600 13px ui-monospace,monospace;color:var(--ansb)}
dl{margin:2px 0 2px 0;display:grid;grid-template-columns:max-content 1fr;gap:2px 10px}
dl.arr>dt{color:var(--dim)}
dt{font:12px ui-monospace,monospace;color:var(--dim);padding-top:1px}
dd{margin:0;min-width:0}
dd>dl{border-left:1px solid var(--line);padding-left:8px}
.num,.null{font-family:ui-monospace,monospace;font-size:12.5px}
.null{color:var(--dim)}
.bar{display:flex;height:14px;border-radius:3px;overflow:hidden;background:var(--line);margin:6px 0}
.bar>span{display:block;height:100%}
.swatch{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;vertical-align:-1px}
.legends{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:12.5px;margin:4px 0 8px}
table.cost{border-collapse:collapse;font-size:12.5px;margin:6px 0;width:auto}
table.cost td,table.cost th{padding:3px 10px 3px 0;text-align:left;border-bottom:1px solid var(--line);font-weight:normal}
table.cost th{color:var(--dim)}
table.cost .r{text-align:right;font-variant-numeric:tabular-nums}
table.replies{width:100%}
table.replies td.wide{width:35%}
table.replies a{color:inherit}
.tiles{display:flex;gap:12px;flex-wrap:wrap;margin:16px 0}
.tile{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px 14px;font-size:12.5px;color:var(--dim);min-width:170px}
.tile .big{font-size:22px;color:var(--fg);font-weight:600}
.summary{margin-bottom:24px}
`;

/** The colour of each cost category in the bars. */
const COLOURS: Record<Category, string> = {
  "system prompt": "#8b5cf6",
  "tool definitions": "#c084fc",
  "history (repeated)": "#a8a29e",
  "tutor context": "#60a5fa",
  "Student message": "#2563eb",
  "tool results": "#f59e0b",
  "answer text and tool calls": "#22c55e",
  reasoning: "#0f766e",
};

const thousands = (n: number) => Math.round(n).toLocaleString("en");
const pct = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((100 * part) / whole)}%` : "–";

/** A stacked bar of segment costs, `scale` the cost a full bar stands for. */
function bar(segments: Segment[], scale: number): string {
  const spans = segments
    .filter((s) => s.cost > 0)
    .map(
      (s) =>
        `<span style="width:${((100 * s.cost) / scale).toFixed(2)}%;background:${COLOURS[s.category]}" title="${esc(`${s.category}: ${cents(s.cost)} · ≈${thousands(s.tokens)} tokens${s.cachedTokens ? ` (${thousands(s.cachedTokens)} cached)` : ""}`)}"></span>`,
    )
    .join("");
  return `<div class="bar">${spans}</div>`;
}

/** The segments as a table: tokens, cached tokens, cost and share. */
function costTable(segments: Segment[], estimatedNote: string): string {
  const total = segments.reduce((sum, s) => sum + s.cost, 0);
  const rows = segments
    .map(
      (s) =>
        `<tr><td><span class="swatch" style="background:${COLOURS[s.category]}"></span>${esc(s.category)}</td><td>${s.category === "reasoning" || s.category === "answer text and tool calls" ? "output" : "input"}</td><td class="r">≈${thousands(s.tokens)}</td><td class="r">${s.cachedTokens ? `≈${thousands(s.cachedTokens)}` : ""}</td><td class="r">${cents(s.cost)}</td><td class="r">${pct(s.cost, total)}</td></tr>`,
    )
    .join("");
  return `<table class="cost"><tr><th>part</th><th></th><th class="r">tokens</th><th class="r">cached</th><th class="r">cost</th><th class="r">share</th></tr>${rows}</table><div class="note">${estimatedNote}</div>`;
}

const ESTIMATE_NOTE =
  "Input and output cost per call are billed by AI Gateway. Their split into parts is an estimate: input by each part's share of the characters, cached tokens counted from the front of the prompt; reasoning as the output tokens the visible answer does not account for (≈3.5 characters a token), unless the call recorded its reasoning tokens.";

type ChatStep = Extract<TraceStep, { kind: "step" }>;

/** The steps of each reply, with the reply's cost. */
const replies = (chat: ChatStep[]) =>
  [...new Set(chat.map((s) => s.reply))].map((reply) => {
    const own = chat.filter((s) => s.reply === reply);
    return { reply, own, total: own.reduce((sum, s) => sum + s.cost.total, 0) };
  });

/** The cost summary at the top: totals, the parts over the whole Chat, and one row per reply. */
function summaryHtml(steps: TraceStep[]): string {
  const chat = steps.filter((s) => s.kind === "step");
  const side = steps.filter((s) => s.kind === "side");
  const costs = chat.map((s) => s.cost);
  const input = costs.reduce((sum, c) => sum + c.input, 0);
  const output = costs.reduce((sum, c) => sum + c.output, 0);
  const sideCost = side.reduce((sum, s) => sum + s.usage.cost, 0);
  const inTokens = costs.reduce((sum, c) => sum + c.inputTokens, 0);
  const cached = costs.reduce((sum, c) => sum + c.cachedTokens, 0);
  const reasoning = costs.reduce((sum, c) => sum + c.reasoningTokens, 0);
  const outTokens = costs.reduce((sum, c) => sum + c.outputTokens, 0);
  const all = sumSegments(costs);
  const perReply = replies(chat);
  const top = Math.max(...perReply.map((r) => r.total), 0);
  const rows = perReply
    .map(({ reply, own, total }) => {
      const c = own.map((s) => s.cost);
      const tools = own
        .flatMap((s) => s.answer.flatMap(partsOf))
        .filter((p) => p.type === "tool_call")
        .map((p) => p.name)
        .join(", ");
      return `<tr><td><a href="#reply-${reply}">${reply}</a></td><td>${time(own[0]!.call).slice(0, 5)}</td><td>${own.length}</td><td class="dim">${esc(tools)}</td><td class="r">${thousands(c.reduce((s, x) => s + x.inputTokens, 0))}</td><td class="r">${pct(
        c.reduce((s, x) => s + x.cachedTokens, 0),
        c.reduce((s, x) => s + x.inputTokens, 0),
      )}</td><td class="r">${thousands(c.reduce((s, x) => s + x.outputTokens, 0))}</td><td class="r">≈${thousands(c.reduce((s, x) => s + x.reasoningTokens, 0))}</td><td class="r"><b>${cents(total)}</b></td><td class="wide">${bar(sumSegments(c), top)}</td></tr>`;
    })
    .join("");
  const legend = all
    .map(
      (s) =>
        `<span class="legend"><span class="swatch" style="background:${COLOURS[s.category]}"></span>${esc(s.category)} <b>${cents(s.cost)}</b> <span class="dim">${pct(s.cost, input + output)}</span></span>`,
    )
    .join("");
  return `<section class="summary">
<div class="tiles">
<div class="tile"><div class="big">${cents(input + output + sideCost)}</div>total · ${chat.length} tutor calls${side.length ? ` + ${side.length} side ${cents(sideCost)}` : ""}</div>
<div class="tile"><div class="big">${cents(input)}</div>input · ${pct(input, input + output)} of tutor cost</div>
<div class="tile"><div class="big">${cents(output)}</div>output · ≈${pct(reasoning, outTokens)} reasoning</div>
<div class="tile"><div class="big">${pct(cached, inTokens)}</div>of ${thousands(inTokens)} input tokens read from cache</div>
</div>
<h3>Where the cost goes</h3>
${bar(all, input + output)}
<div class="legends">${legend}</div>
${details("table", costTable(all, ESTIMATE_NOTE))}
<h3>Per reply</h3>
<table class="cost replies"><tr><th>reply</th><th>time</th><th>steps</th><th>tools called</th><th class="r">input tok</th><th class="r">cached</th><th class="r">output tok</th><th class="r">reasoning</th><th class="r">cost</th><th></th></tr>${rows}</table>
</section>`;
}

/** The trace as one self-contained HTML page. */
export function traceHtml(title: string, calls: ArchivedCall[]): string {
  const names = new Map<string, string>();
  const steps = traceSteps(calls);
  const chat = steps.filter((s) => s.kind === "step");
  const replyCost = new Map(replies(chat).map((r) => [r.reply, r.total]));
  const topStep = Math.max(...chat.map((s) => s.cost.total), 0);
  const nav: string[] = [];
  const body: string[] = [];
  for (const s of steps) {
    const c = s.call;
    if (s.kind === "side") {
      body.push(
        `<div class="side">${time(c)} · <b>${esc(c.traceName)}</b> · a side call, outside the tutor's history <span class="badge">${short(c.id)}</span><span class="badge">${thousands(s.usage.input)} in</span><span class="badge">${thousands(s.usage.output)} out</span><span class="badge">${cents(s.usage.cost)}</span></div>`,
      );
      continue;
    }
    if (s.step === 1) {
      const said = s.added
        .filter((m) => m.role === "user")
        .flatMap(partsOf)
        .map((p) => ownText(String(p.content ?? "")))
        .join(" ");
      const label = said.length > 60 ? `${said.slice(0, 60)}…` : said;
      const cost = cents(replyCost.get(s.reply)!);
      nav.push(
        `<a href="#reply-${s.reply}"><b>${s.reply}</b> ${time(c).slice(0, 5)} <span class="dim">${cost} · ${esc(label)}</span></a>`,
      );
      body.push(
        `<h2 id="reply-${s.reply}">Reply ${s.reply} <span class="dim">· ${time(c)} · ${cost}</span></h2>`,
      );
    }
    body.push(...stepHtml(s, names, topStep));
  }
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head>
<body><nav><a href="#top"><b>Summary</b></a><b>Replies</b>${nav.join("")}</nav><main id="top">
<h1>${esc(title)}</h1>
<div class="note">Each step shows only what is new since the call before it; earlier messages are repeated in every call and left out here. Click a grey line to unfold it; hover a bar for its numbers.</div>
${summaryHtml(steps)}
${body.join("\n")}
</main></body></html>
`;
}

/** One step of a reply: its badges and cost, what is new in its input, and the model's answer. */
function stepHtml(
  s: ChatStep,
  names: Map<string, string>,
  topStep: number,
): string[] {
  const c = s.call;
  const k = s.cost;
  const badges = [
    short(c.id),
    c.model ?? "?",
    `${thousands(k.inputTokens)} in${k.cachedTokens ? ` (${pct(k.cachedTokens, k.inputTokens)} cached)` : ""}`,
    `${thousands(k.outputTokens)} out (${k.reasoningRecorded ? "" : "≈"}${thousands(k.reasoningTokens)} reasoning)`,
    `in ${cents(k.input)} + out ${cents(k.output)} = ${cents(k.total)}`,
    ...(k.seconds
      ? [
          `${k.seconds.toFixed(1)} s${k.firstTokenSeconds ? `, first token ${k.firstTokenSeconds.toFixed(1)} s` : ""}`,
        ]
      : []),
    ...(k.finish ? [`finish: ${k.finish}`] : []),
  ]
    .map((b) => `<span class="badge">${esc(b)}</span>`)
    .join("");
  const reasoningText = s.answer
    .flatMap(partsOf)
    .some((p) => p.type === "reasoning" && String(p.content ?? "").trim());
  return [
    `<h3>Step ${s.step} ${badges}${c.level === "DEFAULT" ? "" : `<span class="badge" style="background:var(--errb);color:#fff">${esc(c.level)}</span>`}</h3>`,
    bar(k.segments, topStep),
    details(
      `<span class="dim">cost of this call by part</span>`,
      costTable(k.segments, ESTIMATE_NOTE),
    ),
    `<div class="note">input: system prompt + tool definitions + ${s.inputMessages} messages, ${s.repeated} of them repeated from the call before (not shown)</div>`,
    ...(s.changed.length
      ? [
          `<div class="note">sent differently than in the call before: ${esc(s.changed.join("; "))}</div>`,
        ]
      : []),
    ...(c.level !== "DEFAULT" && c.statusMessage
      ? [
          `<div class="msg error"><div class="role">error</div><pre>${esc(c.statusMessage)}</pre></div>`,
        ]
      : []),
    ...(s.system
      ? [
          `<div class="msg system">${details(
            `<b>system prompt${s.system.changed ? " (changed)" : ""}</b> <span class="dim">(${chars(s.system.text.length)})</span>`,
            `<pre>${esc(s.system.text)}</pre>`,
          )}</div>`,
        ]
      : []),
    ...(s.tools
      ? [
          `<div class="msg system">${details(
            `<b>tool definitions${s.tools.changed ? " (changed)" : ""}</b> <span class="dim">(${s.tools.list.length} tools, ${chars(JSON.stringify(s.tools.list).length)})</span>`,
            s.tools.list
              .map((t) => {
                const tool = t as { name?: string; description?: string };
                return details(
                  `<b>${esc(tool.name ?? "?")}</b> <span class="dim">(${chars(JSON.stringify(t).length)})</span>`,
                  jsonHtml(t),
                );
              })
              .join(""),
          )}</div>`,
        ]
      : []),
    ...s.added.map((m) => messageHtml(m, names)),
    `<div class="msg answer"><div class="role">model answer</div>${
      reasoningText
        ? ""
        : `<div class="note">reasoning: ${k.reasoningRecorded ? "" : "≈"}${thousands(k.reasoningTokens)} tokens (${cents(k.segments.find((x) => x.category === "reasoning")?.cost ?? 0)}), its text not returned by the model</div>`
    }${s.answer
      .flatMap(partsOf)
      .map((p) => partHtml(p, names))
      .join("")}</div>`,
  ];
}

/** A message added since the call before: the Student's, or tool results. */
function messageHtml(m: GenAiMessage, names: Map<string, string>): string {
  if (m.role === "user")
    return `<div class="msg user"><div class="role">Student</div>${partsOf(m)
      .map((p) =>
        p.type === "text"
          ? userHtml(String(p.content ?? ""))
          : partHtml(p, names),
      )
      .join("")}</div>`;
  return `<div class="msg tool-msg"><div class="role">${esc(m.role === "tool" ? "tool results" : m.role)}</div>${partsOf(
    m,
  )
    .map((p) => partHtml(p, names))
    .join("")}</div>`;
}
