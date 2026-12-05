import type { ArchivedCall } from "./archive-bundle";
import { AgentError } from "./config";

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

export const asJson = (value: unknown): unknown => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

/**
 * A chat-reply call's request as `pnpm replay --request` reads it: the
 * system prompt, the messages and the tools, as archived.
 */
export function requestOf(c: ArchivedCall): {
  messages: GenAiMessage[];
  tools: unknown[];
} {
  if (c.traceName !== "chat-reply")
    throw new AgentError(
      `--request covers chat-reply calls, not ${c.traceName}.`,
    );
  const input = asJson(c.input) as
    GenAiMessage[] | { messages?: GenAiMessage[]; tools?: unknown[] };
  return Array.isArray(input)
    ? { messages: input, tools: [] }
    : { messages: input?.messages ?? [], tools: input?.tools ?? [] };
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

export type TraceStep =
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
export function traceSteps(calls: ArchivedCall[]): TraceStep[] {
  let previous: GenAiMessage[] = [];
  let system: string | undefined;
  let reply = 0;
  let step = 0;
  return calls
    .toSorted((a, b) => a.startTime.localeCompare(b.startTime))
    .map((call): TraceStep => {
      const usage = usageOf(call);
      if (call.traceName !== "chat-reply") return { kind: "side", call, usage };
      const { messages } = requestOf(call);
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
      previous = [...rest];
      const output = asJson(call.output);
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
        added: added.filter((m) => m.role !== "assistant"),
        answer: Array.isArray(output) ? (output as GenAiMessage[]) : [],
      };
    });
}

const partsOf = (m: GenAiMessage): GenAiPart[] =>
  m.parts ?? [{ type: "text", content: m.content }];
const short = (id: string) => id.slice(0, 8);
const time = (c: ArchivedCall) => c.startTime.slice(11, 19);
const usageText = (u: Usage) =>
  `${u.input}${u.cached ? ` (+${u.cached} cached)` : ""} in, ${u.output} out, $${u.cost.toFixed(4)}`;

function partText(part: GenAiPart): string {
  if (part.type === "text") return String(part.content ?? "");
  if (part.type === "reasoning")
    return `(reasoning) ${String(part.content ?? "")}`;
  if (part.type === "tool_call")
    return `[call ${part.name}] ${JSON.stringify(part.arguments)}`;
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
  const match = /<tutor-context>([\s\S]*?)<\/tutor-context>/.exec(text);
  if (!match) return `<div class="said">${esc(text)}</div>`;
  const own = text.replace(match[0], "").trim();
  return (
    details(
      `tutor context <span class="dim">(${chars(match[1]!.length)}, written by code)</span>`,
      `<pre>${esc(match[1]!.trim())}</pre>`,
    ) + `<div class="said">${esc(own)}</div>`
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
`;

/** The trace as one self-contained HTML page. */
export function traceHtml(title: string, calls: ArchivedCall[]): string {
  const names = new Map<string, string>();
  const steps = traceSteps(calls);
  const nav: string[] = [];
  const body: string[] = [];
  for (const s of steps) {
    const c = s.call;
    const badges = [
      short(c.id),
      c.model ?? "?",
      `${s.usage.input.toLocaleString("en")}${s.usage.cached ? ` +${s.usage.cached.toLocaleString("en")} cached` : ""} in`,
      `${s.usage.output.toLocaleString("en")} out`,
      `$${s.usage.cost.toFixed(4)}`,
    ]
      .map((b) => `<span class="badge">${esc(b)}</span>`)
      .join("");
    if (s.kind === "side") {
      body.push(
        `<div class="side">${time(c)} · <b>${esc(c.traceName)}</b> · a side call, outside the tutor's history ${badges}</div>`,
      );
      continue;
    }
    if (s.step === 1) {
      const said = s.added
        .filter((m) => m.role === "user")
        .flatMap(partsOf)
        .map((p) =>
          String(p.content ?? "")
            .replace(/<tutor-context>[\s\S]*?<\/tutor-context>/, "")
            .trim(),
        )
        .join(" ");
      const label = said.length > 60 ? `${said.slice(0, 60)}…` : said;
      nav.push(
        `<a href="#reply-${s.reply}"><b>${s.reply}</b> ${time(c).slice(0, 5)} <span class="dim">${esc(label)}</span></a>`,
      );
      body.push(
        `<h2 id="reply-${s.reply}">Reply ${s.reply} <span class="dim">· ${time(c)}</span></h2>`,
      );
    }
    body.push(
      `<h3>Step ${s.step} ${badges}${c.level === "DEFAULT" ? "" : `<span class="badge" style="background:var(--errb);color:#fff">${esc(c.level)}</span>`}</h3>`,
      `<div class="note">input: system prompt + ${s.inputMessages} messages, ${s.repeated} of them repeated from the call before (not shown)</div>`,
      ...(s.changed.length
        ? [
            `<div class="note">sent differently than in the call before: ${esc(s.changed.join("; "))}</div>`,
          ]
        : []),
    );
    if (c.level !== "DEFAULT" && c.statusMessage)
      body.push(
        `<div class="msg error"><div class="role">error</div><pre>${esc(c.statusMessage)}</pre></div>`,
      );
    if (s.system)
      body.push(
        `<div class="msg system">${details(
          `<b>system prompt${s.system.changed ? " (changed)" : ""}</b> <span class="dim">(${chars(s.system.text.length)})</span>`,
          `<pre>${esc(s.system.text)}</pre>`,
        )}</div>`,
      );
    for (const m of s.added) {
      if (m.role === "user")
        body.push(
          `<div class="msg user"><div class="role">Student</div>${partsOf(m)
            .map((p) =>
              p.type === "text"
                ? userHtml(String(p.content ?? ""))
                : partHtml(p, names),
            )
            .join("")}</div>`,
        );
      else
        body.push(
          `<div class="msg tool-msg"><div class="role">${esc(m.role === "tool" ? "tool results" : m.role)}</div>${partsOf(
            m,
          )
            .map((p) => partHtml(p, names))
            .join("")}</div>`,
        );
    }
    body.push(
      `<div class="msg answer"><div class="role">model answer</div>${s.answer
        .flatMap(partsOf)
        .map((p) => partHtml(p, names))
        .join("")}</div>`,
    );
  }
  const total = steps.reduce((sum, s) => sum + s.usage.cost, 0);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head>
<body><nav><b>Replies</b>${nav.join("")}</nav><main>
<h1>${esc(title)}</h1>
<div class="note">${steps.length} calls · $${total.toFixed(4)} · each step shows only what is new since the call before it; earlier messages are repeated in every call and left out here. Click a grey line to unfold it.</div>
${body.join("\n")}
</main></body></html>
`;
}
