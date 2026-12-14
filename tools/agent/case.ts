import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { type ArchivedCall, asJson, type Manifest } from "./archive-bundle";
import { casesDir, readManifest, writeManifest } from "./archive";
import {
  type GenAiMessage,
  type GenAiPart,
  inputOf,
  partsOf,
} from "./case-call";
import { AgentError } from "./config";
import type { SessionSnapshot } from "./session-bundle";
import {
  cardsSession,
  scanSession,
  showSession,
  traceSession,
} from "./session-view";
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

const casesRoot = (env: Env) => path.join(casesDir(env), "cases");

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
    manifest: readManifest(caseId, env),
    run: JSON.parse(gz("run.json.gz")),
    calls: gz("calls.jsonl.gz")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as ArchivedCall),
  };
}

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
    ...(m.observations.length > 0
      ? [`observations: ${m.observations.map((o) => `#${o}`).join(" ")}`]
      : []),
    ...(m.note ? [`note: ${m.note}`] : []),
  ];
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

/** One archived call: its labels, prompt (system prompt by length only) and answer. */
function callDetail(c: ArchivedCall): string[] {
  const { messages } = inputOf(c);
  const output = (asJson(c.output) ?? []) as GenAiMessage[];
  const render = (m: GenAiMessage) =>
    m.role === "system" && typeof m.content === "string"
      ? `--- system (${m.content.length} chars; the prompt in code at ${String(c.metadata.appCommit ?? "an unknown commit")})`
      : [`--- ${m.role}`, ...partsOf(m).map(partText)].join("\n");
  return [
    `call ${c.id} ${c.traceName} · ${c.model ?? "?"} · ${c.startTime} · $${(c.cost ?? 0).toFixed(4)} · ${c.level}${c.statusMessage ? ` ${c.statusMessage}` : ""}`,
    ...messages.map(render),
    "=== answer",
    ...(Array.isArray(output) ? output.map(render) : [String(output)]),
  ];
}

/** A session case's snapshot; refuses a map case. */
function sessionOf(run: Record<string, unknown>): SessionSnapshot {
  if (!run.session)
    throw new AgentError("This case is a map build, not a session.");
  return run.session as SessionSnapshot;
}

/** `scan`, `trace` and `cards` of a session case. */
function readSession(
  what: "scan" | "trace" | "cards",
  caseId: string,
  html: boolean,
  env: Env,
): string {
  const { run, calls } = loadCase(caseId, env);
  const snapshot = sessionOf(run);
  if (what === "scan") return scanSession(snapshot, calls).join("\n");
  if (what === "trace") return traceSession(snapshot, calls, html);
  return cardsSession(snapshot);
}

function list(env: Env): string {
  const root = casesRoot(env);
  if (!existsSync(root)) return `No cases in ${root}.`;
  return readdirSync(root)
    .toSorted()
    .map((id) => {
      const m = readManifest(id, env);
      const obs = m.observations.map((o) => `#${o}`).join(" ");
      const note = (m.note ?? "").split("\n")[0]!;

      return `${id}  ${m.course.name}  ${m.calls.archived} calls $${m.cost.toFixed(3)}${m.analyzedAt ? "  analyzed" : ""}${obs ? `  ${obs}` : ""}${note ? `  "${clip(note, 70)}"` : ""}`;
    })
    .join("\n");
}

function show(caseId: string, section: string | undefined, env: Env): string {
  const { manifest, run, calls } = loadCase(caseId, env);
  const header = headerLines(manifest);
  if (manifest.kind === "session")
    return [
      ...header,
      "",
      showSession(sessionOf(run), calls, section === "full"),
    ].join("\n");
  if (section === "calls")
    return [
      ...header,
      "",
      formatSection("calls", run.snapshot as Snapshot, calls.map(asCall)),
    ].join("\n");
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
  writeManifest(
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
  writeManifest(
    caseId,
    { ...manifest, analyzedAt: new Date().toISOString() },
    `case ${caseId}: analyzed`,
    env,
  );
  return `${caseId} marked analyzed; pushed.`;
}

const USAGE =
  "Usage: pnpm case list | show <caseId> [section|calls|full] | scan <caseId> | trace <caseId> [--html] | cards <caseId> | call <caseId> <callId> [--request] | cite <caseId> <issue>… | analyzed <caseId>";

export function caseCommand(
  args: string[],
  env: Env = process.env,
): string | Promise<string> {
  const [what, caseId, more] = args;
  if (what === "list") return list(env);
  if (what === "show" && caseId) return show(caseId, more, env);
  if (what === "cite" && caseId && more)
    return cite(caseId, args.slice(2), env);
  if (what === "analyzed" && caseId) return markAnalyzed(caseId, env);
  if ((what === "scan" || what === "trace" || what === "cards") && caseId)
    return readSession(what, caseId, args.includes("--html"), env);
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
    if (asRequest) return JSON.stringify(inputOf(found[0]!), null, 2);
    return callDetail(found[0]!).join("\n");
  }
  throw new AgentError(USAGE);
}
