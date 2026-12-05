import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import type { ArchivedCall, Manifest } from "./archive-bundle";
import {
  chatFacts,
  replyCallIds,
  scanTable,
  short,
  type UiMessage,
  type UiPart,
} from "./case-chat";
import { allRows } from "./archive";
import { type Chunk, cards } from "./case-cards";
import { AgentError } from "./config";
import {
  type Call,
  flagLines,
  formatSection,
  SECTIONS,
  type Section,
  type Snapshot,
} from "./inspect";

/**
 * `pnpm case list | show <caseId> [section] | call <caseId> <callId>`: reads
 * the cases archived in the private cases repo (docs/agents/cases.md), as
 * text for analysis, from its files. `cite <caseId> <issue>…` records the
 * observation issues a case shows in its manifest and pushes the cases repo;
 * `analyzed <caseId>` sets its `analyzedAt` the same way.
 */

type Env = Record<string, string | undefined>;

const casesRoot = (env: Env) =>
  path.join(
    env.MASTERY_CASES_DIR ?? path.join(homedir(), "project-mastery-cases"),
    "cases",
  );

type Case = {
  manifest: Manifest;
  run: Record<string, unknown>;
  calls: ArchivedCall[];
};

function loadCase(caseId: string, env: Env): Case {
  const dir = path.join(casesRoot(env), caseId);
  if (!existsSync(path.join(dir, "manifest.json")))
    throw new AgentError(`No case ${caseId} in ${casesRoot(env)}.`);
  const gz = (name: string) =>
    gunzipSync(readFileSync(path.join(dir, name))).toString("utf8");
  return {
    manifest: JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8")),
    run: JSON.parse(gz("run.json.gz")),
    calls: gz("calls.jsonl.gz")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as ArchivedCall),
  };
}

const hhmm = (time: string) => new Date(time).toISOString().slice(11, 16);
const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max)}… (${text.length} chars)` : text;

/** The manifest's labels in a few lines. */
function headerLines(m: Manifest): string[] {
  const materials = m.shape.materials;
  const pages = materials.reduce((sum, x) => sum + (x.pages ?? 0), 0);
  const languages = [
    ...new Set(materials.map((x) => x.language).filter(Boolean)),
  ];
  return [
    `case ${m.caseId} · ${m.kind} · ${m.course.name} (${m.course.id})`,
    `shape: ${materials.length} Materials, ${pages} pages, ${languages.join("/") || "language unknown"}`,
    `archived ${m.archivedAt} · code ${m.appCommits.join(", ") || "unknown"} · ${m.models.join(", ")} · ${m.calls.archived} calls (${m.calls.missing} missing) · $${m.cost.toFixed(4)}`,
    ...(m.run.startedAt ? [`run started ${m.run.startedAt}`] : []),
    ...(m.rating ? [`rating: ${m.rating}/5 ${m.ratingNote ?? ""}`.trim()] : []),
    ...(m.observations.length > 0
      ? [`observations: ${m.observations.map((o) => `#${o}`).join(" ")}`]
      : []),
    ...(m.note ? [`note: ${m.note}`] : []),
  ];
}

const indent = (text: string, by = "    ") => text.replace(/^/gm, by);

/** KC names by id, from the topics and grades a Chat's tool outputs carry. */
function kcNames(messages: UiMessage[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const part of messages.flatMap((m) => m.parts ?? [])) {
    const kcs = (part.output as { kcs?: unknown } | null)?.kcs;
    if (!Array.isArray(kcs)) continue;
    for (const kc of kcs as Array<{ id?: unknown; name?: unknown }>)
      if (typeof kc?.id === "string" && typeof kc.name === "string")
        names.set(kc.id, kc.name);
  }
  return names;
}

type AskedPart = {
  form?: string;
  kcId?: string;
  prompt?: string;
  options?: string[] | null;
};

/** A tool call in the transcript: an ask's Question and a grade in full, others clipped. */
function toolLine(part: UiPart, names: Map<string, string>): string {
  const name = part.type.slice("tool-".length);
  const input = (part.input ?? {}) as Record<string, unknown>;
  const failed =
    part.state === "output-error" ? ` FAILED ${part.errorText ?? ""}` : "";
  if (name === "ask" && Array.isArray(input.parts)) {
    const leadIn = typeof input.leadIn === "string" ? input.leadIn : "";
    const asked = (input.parts as AskedPart[]).map((p, i) =>
      [
        `${i + 1}. ${p.form ?? "?"} · ${names.get(p.kcId ?? "") ?? short(p.kcId ?? "unknown")}`,
        indent(String(p.prompt ?? ""), "   "),
        ...(p.options?.length ? [`   options: ${p.options.join(" | ")}`] : []),
      ].join("\n"),
    );
    const shown = [leadIn, input.prompt, ...asked].filter(Boolean).join("\n\n");
    return `  [ask, ${asked.length} parts]${failed}\n${indent(shown)}`;
  }
  if (name === "grade" && Array.isArray(input.results)) {
    const results = (
      input.results as Array<{
        position?: number;
        result?: string;
        note?: string;
      }>
    ).map((r) => `part ${r.position} ${r.result}: ${r.note ?? ""}`);
    return `  [grade, help ${String(input.help)}]${failed}\n${indent(results.join("\n"))}`;
  }
  if (name === "ask" && typeof input.prompt === "string") {
    const kcs = Array.isArray(input.kcIds) ? input.kcIds.length : 0;
    const leadIn = typeof input.leadIn === "string" ? input.leadIn : "";
    const shown = [leadIn, input.prompt].filter(Boolean).join("\n\n");
    return `  [ask, ${kcs} KCs]${failed}\n${shown.replace(/^/gm, "    ")}`;
  }
  return `  [${name}]${failed} ${clip(JSON.stringify(input), 400)}`;
}

/**
 * A Chat as a transcript: each message with its time (UTC), the AI's text
 * and tool calls, and under each reply the ids of the model calls that made
 * it, for citing and replaying.
 */
export function transcript(
  messages: UiMessage[],
  calls: Array<Pick<ArchivedCall, "id" | "traceName" | "startTime">>,
): string[] {
  const callIds = replyCallIds(messages, calls);
  const names = kcNames(messages);
  const lines: string[] = [];
  for (const [index, message] of messages.entries()) {
    const parts = message.parts ?? [];
    const text = parts
      .filter((p) => p.type === "text" && p.text)
      .map((p) => p.text!)
      .join("\n");
    if (message.role === "user") {
      lines.push(`${hhmm(message.created_at)} Student: ${text}`, "");
      continue;
    }
    const ids = callIds[index]!.map(short);
    lines.push(
      `${hhmm(message.created_at)} AI (${text.length} chars; calls ${ids.join(" ") || "none"}):`,
      text,
      ...parts
        .filter((p) => p.type.startsWith("tool-"))
        .map((p) => toolLine(p, names)),
      "",
    );
  }
  return lines;
}

/** An archived call as `inspect` lists calls. */
function asCall(c: ArchivedCall): Call {
  const usage = c.usage as { input?: number; output?: number };
  return {
    id: c.id,
    name: c.traceName,
    model: c.model,
    startTime: c.startTime,
    endTime: c.endTime,
    level: c.level,
    statusMessage: c.statusMessage,
    inputTokens: usage.input ?? 0,
    outputTokens: usage.output ?? 0,
    cost: c.cost,
    metadata: Object.fromEntries(
      Object.entries(c.metadata).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    ),
  };
}

type GenAiPart = {
  type: string;
  content?: unknown;
  name?: string;
  arguments?: unknown;
  response?: unknown;
};
type GenAiMessage = { role: string; content?: unknown; parts?: GenAiPart[] };

const asJson = (value: unknown): unknown => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

function partText(part: GenAiPart): string {
  if (part.type === "text" || part.type === "reasoning")
    return part.type === "reasoning"
      ? `(reasoning) ${String(part.content ?? "")}`
      : String(part.content ?? "");
  if (part.type === "tool_call")
    return `[call ${part.name}] ${JSON.stringify(part.arguments)}`;
  if (part.type === "tool_call_response")
    return `[result] ${clip(JSON.stringify(part.response), 2000)}`;
  return `[${part.type}] ${JSON.stringify(part)}`;
}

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

/** One archived call: its labels, prompt (system prompt by length only) and answer. */
function callDetail(c: ArchivedCall): string[] {
  const input = asJson(c.input);
  const messages = (
    Array.isArray(input)
      ? input
      : ((input as { messages?: unknown })?.messages ?? [])
  ) as GenAiMessage[];
  const output = (asJson(c.output) ?? []) as GenAiMessage[];
  const render = (m: GenAiMessage) =>
    m.role === "system" && typeof m.content === "string"
      ? `--- system (${m.content.length} chars; the prompt in code at ${String(c.metadata.appCommit ?? "an unknown commit")})`
      : [
          `--- ${m.role}`,
          ...(m.parts ?? [{ type: "text", content: m.content }]).map(partText),
        ].join("\n");
  return [
    `call ${c.id} ${c.traceName} · ${c.model ?? "?"} · ${c.startTime} · $${(c.cost ?? 0).toFixed(4)} · ${c.level}${c.statusMessage ? ` ${c.statusMessage}` : ""}`,
    ...messages.map(render),
    "=== answer",
    ...(Array.isArray(output) ? output.map(render) : [String(output)]),
  ];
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
  user: "(Student; its tutor context dropped)",
  tool: "(tool result; now its step summary)",
};

/**
 * A Chat's model calls as one readable trace. Each chat-reply call resends the
 * system prompt and the whole history, so a call shows only the messages added
 * since the previous call (the Student's new message with its tutor context,
 * or the last step's tool calls and results) and its answer. The system prompt
 * is printed once, and again only when it changes.
 */
export function trace(caseId: string, calls: ArchivedCall[]): string[] {
  const lines = [
    `case ${caseId} · trace · each call shows only what is new since the call before it`,
  ];
  let previous: GenAiMessage[] = [];
  let system: string | undefined;
  let reply = 0;
  let step = 0;
  const time = (c: ArchivedCall) => c.startTime.slice(11, 19);
  const usage = (c: ArchivedCall) => {
    const u = c.usage as {
      input?: number;
      input_cached_tokens?: number;
      output?: number;
    };
    const cached = u.input_cached_tokens
      ? ` (+${u.input_cached_tokens} cached)`
      : "";
    return `${u.input ?? 0}${cached} in, ${u.output ?? 0} out, $${(c.cost ?? 0).toFixed(4)}`;
  };
  for (const c of calls.toSorted((a, b) =>
    a.startTime.localeCompare(b.startTime),
  )) {
    if (c.traceName !== "chat-reply") {
      lines.push(
        "",
        `##### ${time(c)} ${c.traceName} ${short(c.id)} · ${usage(c)} · a side call, outside the tutor's history`,
      );
      continue;
    }
    const { messages } = requestOf(c);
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
            `message ${i + 1} ${CHANGE[m.role] ?? `(${m.role})`} ${before.length} → ${now.length} chars`,
          ];
    });
    if (added.some((m) => m.role === "user") || reply === 0) {
      reply += 1;
      step = 0;
    }
    step += 1;
    lines.push(
      "",
      `${step === 1 ? "=".repeat(70) + "\n" : ""}##### ${time(c)} reply ${reply}, step ${step} · call ${short(c.id)} · ${c.model ?? "?"} · ${usage(c)}${c.level === "DEFAULT" ? "" : ` · ${c.level} ${c.statusMessage ?? ""}`}`,
      `(input: system prompt + ${rest.length} messages; ${rest.length - added.length} repeated from the call before)`,
      ...(changed.length
        ? [
            `(sent differently than in the call before: ${changed.join(", ")}; \`case call\` prints the full input)`,
          ]
        : []),
    );
    if (prompt !== undefined && prompt !== system) {
      lines.push(
        `--- system prompt${system === undefined ? "" : " (changed)"} (${prompt.length} chars)`,
        prompt,
      );
      system = prompt;
    }
    for (const m of added)
      if (m.role === "assistant")
        lines.push("--- assistant: the previous call's answer, shown there");
      else
        lines.push(
          `--- new ${m.role}`,
          ...(m.parts ?? [{ type: "text", content: m.content }]).map((p) =>
            p.type === "tool_call_response"
              ? `[result] ${JSON.stringify(p.response)}`
              : partText(p),
          ),
        );
    const output = (asJson(c.output) ?? []) as GenAiMessage[];
    lines.push("=== answer");
    for (const m of Array.isArray(output) ? output : [])
      lines.push(...(m.parts ?? []).map(partText));
    previous = [...rest];
  }
  return lines;
}

function list(env: Env): string {
  const root = casesRoot(env);
  if (!existsSync(root)) return `No cases in ${root}.`;
  return readdirSync(root)
    .toSorted()
    .map((id) => {
      const m = JSON.parse(
        readFileSync(path.join(root, id, "manifest.json"), "utf8"),
      ) as Manifest;
      const obs = m.observations.map((o) => `#${o}`).join(" ");
      const note = (m.note ?? "").split("\n")[0]!;
      const rating = `${m.rating ? `  ${m.rating}/5` : ""}${m.analyzedAt ? "  analyzed" : ""}`;
      return `${id}  ${m.course.name}  ${m.calls.archived} calls $${m.cost.toFixed(3)}${rating}${obs ? `  ${obs}` : ""}${note ? `  "${clip(note, 70)}"` : ""}`;
    })
    .join("\n");
}

function show(caseId: string, section: string | undefined, env: Env): string {
  const { manifest, run, calls } = loadCase(caseId, env);
  const header = headerLines(manifest);
  if (section === "calls")
    return [
      ...header,
      "",
      formatSection("calls", run.snapshot as Snapshot, calls.map(asCall)),
    ].join("\n");
  if (manifest.kind === "chat") {
    if (section)
      throw new AgentError(
        `A Chat case shows its transcript or "calls", not ${section}.`,
      );
    return [
      ...header,
      "",
      ...transcript(run.messages as UiMessage[], calls),
    ].join("\n");
  }
  const snapshot = run.snapshot as Snapshot;
  const mapCalls = calls.map(asCall);
  if (section) {
    if (!(SECTIONS as readonly string[]).includes(section))
      throw new AgentError(`Sections: ${SECTIONS.join(", ")}.`);
    return [
      ...header,
      "",
      formatSection(section as Section, snapshot, mapCalls),
    ].join("\n");
  }
  return [
    ...header,
    `\n== flags ==\n${flagLines(snapshot, mapCalls).join("\n")}`,
    ...SECTIONS.map(
      (x) => `\n== ${x} ==\n${formatSection(x, snapshot, mapCalls)}`,
    ),
  ].join("\n");
}

/** The observation numbers after citing `issues`: each once, in order. */
export function citedObservations(
  current: Array<string | number>,
  issues: string[],
): number[] {
  const numbers = issues.map((issue) => Number(issue.replace(/^#/, "")));
  if (numbers.some((n) => !Number.isInteger(n) || n <= 0))
    throw new AgentError(`Not issue numbers: ${issues.join(" ")}.`);
  return [...new Set([...current.map(Number), ...numbers])].toSorted(
    (a, b) => a - b,
  );
}

/** Records observation issues in a case's manifest and pushes the cases repo. */
function cite(caseId: string, issues: string[], env: Env): string {
  const manifest = readManifest(caseId, env);
  const observations = citedObservations(manifest.observations, issues);
  const list = observations.map((o) => `#${o}`).join(" ");
  if (observations.length === manifest.observations.length)
    return `${caseId} already cites ${list}.`;
  pushManifest(
    caseId,
    { ...manifest, observations },
    `case ${caseId}: observations ${list}`,
    env,
  );
  return `${caseId} cites ${list}; pushed.`;
}

/** Sets a case's `analyzedAt` to now (`/analyze` read it) and pushes the cases repo. */
function markAnalyzed(caseId: string, env: Env): string {
  const manifest = readManifest(caseId, env);
  if (manifest.analyzedAt) return `${caseId} was already analyzed.`;
  pushManifest(
    caseId,
    { ...manifest, analyzedAt: new Date().toISOString() },
    `case ${caseId}: analyzed`,
    env,
  );
  return `${caseId} marked analyzed; pushed.`;
}

function readManifest(caseId: string, env: Env): Manifest {
  try {
    return JSON.parse(
      readFileSync(path.join(casesRoot(env), caseId, "manifest.json"), "utf8"),
    ) as Manifest;
  } catch {
    throw new AgentError(`No case ${caseId}.`);
  }
}

function pushManifest(
  caseId: string,
  manifest: Manifest,
  message: string,
  env: Env,
): void {
  const file = path.join(casesRoot(env), caseId, "manifest.json");
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  const repo = path.dirname(casesRoot(env));
  const git = (args: string[]) =>
    execFileSync("git", args, { cwd: repo, stdio: "ignore" });
  git(["add", path.relative(repo, file)]);
  git(["commit", "-q", "-m", message]);
  git(["push", "-q"]);
}

/** The numbers of Chat cases side by side (see `scanTable`). */
function scan(caseIds: string[], env: Env): string {
  return scanTable(
    caseIds.map((id) => {
      const { manifest, run, calls } = loadCase(id, env);
      if (manifest.kind !== "chat")
        throw new AgentError(`${id} is a map case; scan reads Chat cases.`);
      return [id, chatFacts(manifest, run.messages as UiMessage[], calls)];
    }),
  );
}

/** The Questions of a Chat with their slides, for an agent that answers blind. */
async function cardsOf(caseId: string, env: Env): Promise<string> {
  const { manifest, run } = loadCase(caseId, env);
  if (manifest.kind !== "chat")
    throw new AgentError(`${caseId} is a map case; cards reads Chat cases.`);
  let chunks = run.chunks as Chunk[] | undefined;
  const from = chunks ? "the archive" : "staging (the archive holds no chunks)";
  chunks ??= await allRows<Chunk>(
    `chunks?course_id=eq.${manifest.course.id}&select=id,markdown&order=id`,
    env,
  );
  return [
    `case ${caseId} · cards · sources from ${from}`,
    "",
    ...cards(run.messages as UiMessage[], run.snapshot as Snapshot, chunks),
  ].join("\n");
}

const USAGE =
  "Usage: pnpm case list | show <caseId> [section|calls] | scan <caseId>… | cards <caseId> | trace <caseId> | call <caseId> <callId> [--request] | cite <caseId> <issue>… | analyzed <caseId>";

export function caseCommand(
  args: string[],
  env: Env = process.env,
): string | Promise<string> {
  const [what, caseId, more] = args;
  if (what === "list") return list(env);
  if (what === "scan" && caseId) return scan(args.slice(1), env);
  if (what === "cards" && caseId) return cardsOf(caseId, env);
  if (what === "trace" && caseId)
    return trace(caseId, loadCase(caseId, env).calls).join("\n");
  if (what === "show" && caseId) return show(caseId, more, env);
  if (what === "cite" && caseId && more)
    return cite(caseId, args.slice(2), env);
  if (what === "analyzed" && caseId) return markAnalyzed(caseId, env);
  if (what === "call" && caseId && more) {
    const asRequest = args.includes("--request");
    const found = loadCase(caseId, env).calls.filter((c) =>
      c.id.startsWith(more),
    );
    if (found.length !== 1)
      throw new AgentError(
        found.length === 0
          ? `No call ${more} in ${caseId}.`
          : `${more} names ${found.length} calls; give more of the id.`,
      );
    if (asRequest) return JSON.stringify(requestOf(found[0]!), null, 2);
    return callDetail(found[0]!).join("\n");
  }
  throw new AgentError(USAGE);
}
