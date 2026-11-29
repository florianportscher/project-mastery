/**
 * The facts `/sitting` opens with, in five parts: Goal, Your turn, Since the
 * last sitting, Due and Inbox (`tools/sitting/brief.sh`, issue #487).
 *
 *   tools/sitting/brief.sh [--dry]     (runs `pnpm -s agent brief`)
 *
 * It reads GitHub, the staging database and the repo as on `origin/main`, and
 * keeps one GitHub milestone per Now item of ROADMAP.md: its title the item's
 * bold name, its description the done-when. A missing one is created, a
 * changed description updated, and the milestone of an item no longer under
 * Now closed. "Since" starts at the previous briefing, kept in
 * `.git/sitting-last`, or 7 days back on the first run. `--dry` prints the
 * milestone changes without making them and leaves `.git/sitting-last` alone.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { maintainerId } from "./archive";
import { queryStagingSql } from "./staging";

const DAY = 86_400_000;

/** Due thresholds: days since the newest report, or PRs merged since. */
export const DUE = {
  retroDays: 14,
  realityDays: 14,
  realityPrs: 15,
  gardenDays: 14,
  showcaseFeats: 10,
};

export type NowItem = { name: string; doneWhen: string };

/** The Now items of ROADMAP.md, each with its bold name and done-when. */
export function parseNow(roadmap: string): NowItem[] {
  const lines = roadmap.replace(/\r/g, "").split("\n");
  const start = lines.findIndex((l) => /^##\s+Now\s*$/.test(l));
  if (start < 0) return [];
  const items: NowItem[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^##\s/.test(line)) break;
    const item = /^\d+\.\s+\*\*(.+?)\*\*/.exec(line);
    if (item) {
      items.push({ name: item[1]!.trim().replace(/\.$/, ""), doneWhen: "" });
      continue;
    }
    const done = /^\s+-\s+Done when:\s*(.+)$/.exec(line);
    const last = items.at(-1);
    if (done && last && !last.doneWhen) last.doneWhen = done[1]!.trim();
  }
  return items;
}

export type Milestone = {
  number: number;
  title: string;
  description: string;
  state: "open" | "closed";
  openIssues: number;
  closedIssues: number;
};

/** One write to GitHub's milestones: a create when `number` is missing. */
export type MilestoneChange = {
  number?: number;
  title: string;
  description?: string;
  state?: "open" | "closed";
};

/** What keeps the milestones in step with the Now items. */
export function planMilestones(
  now: NowItem[],
  existing: Milestone[],
): MilestoneChange[] {
  const changes: MilestoneChange[] = [];
  for (const item of now) {
    const m = existing.find((e) => e.title === item.name);
    if (!m) {
      changes.push({ title: item.name, description: item.doneWhen });
      continue;
    }
    const change: MilestoneChange = { number: m.number, title: m.title };
    if (m.description.trim() !== item.doneWhen)
      change.description = item.doneWhen;
    if (m.state === "closed") change.state = "open";
    if (change.description !== undefined || change.state) changes.push(change);
  }
  for (const m of existing) {
    if (m.state === "open" && !now.some((i) => i.name === m.title))
      changes.push({ number: m.number, title: m.title, state: "closed" });
  }
  return changes;
}

export function describeChange(c: MilestoneChange): string {
  if (c.number === undefined) return `created milestone "${c.title}"`;
  const what = [
    c.state === "closed" && "closed (no longer under Now)",
    c.state === "open" && "reopened",
    c.description !== undefined && "done-when updated",
  ].filter(Boolean);
  return `milestone "${c.title}": ${what.join(", ")}`;
}

export function daysBetween(from: string, to: string): number {
  return Math.floor((Date.parse(to) - Date.parse(from)) / DAY);
}

export type DueFacts = {
  /** ISO time of the briefing. */
  now: string;
  /** Newest report dates (YYYY-MM-DD), or undefined when there is none. */
  retro?: string;
  reality?: string;
  mergedSinceReality: number;
  garden?: string;
  codeChangedSinceGarden: boolean;
  /** ISO time `README.md` last changed. */
  readme?: string;
  featsSinceReadme: number;
};

/** One line per routine, ending in the command that starts it when due. */
export function dueLines(f: DueFacts): string[] {
  const age = (d: string) => daysBetween(`${d}T00:00:00Z`, f.now);
  const line = (name: string, facts: string, due: boolean, run: string) =>
    `  ${name.padEnd(14)}${facts}${due ? `: due, run ${run}` : ""}`;
  const since = (d: string | undefined, what: string) =>
    d ? `newest ${d}, ${age(d)} days ago` : `no ${what} yet`;
  return [
    line(
      "retro",
      since(f.retro, "report"),
      !f.retro || age(f.retro) >= DUE.retroDays,
      "/retro in its own session",
    ),
    line(
      "reality check",
      `${since(f.reality, "report")}, ${f.mergedSinceReality} PRs merged since`,
      !f.reality ||
        age(f.reality) > DUE.realityDays ||
        f.mergedSinceReality >= DUE.realityPrs,
      "/reality-check in its own session",
    ),
    line(
      "garden",
      `${since(f.garden, "report")}${f.codeChangedSinceGarden ? ", code changed since" : ", no code changed since"}`,
      f.codeChangedSinceGarden &&
        (!f.garden || age(f.garden) >= DUE.gardenDays),
      "pnpm garden",
    ),
    line(
      "showcase",
      `${f.featsSinceReadme} feat PRs merged since README.md changed`,
      f.featsSinceReadme >= DUE.showcaseFeats,
      "/showcase in its own session",
    ),
  ];
}

export type Observation = {
  number: number;
  title: string;
  state: "OPEN" | "CLOSED";
  createdAt: string;
  closedAt: string | null;
  labels: string[];
  comments: { body: string; createdAt: string }[];
};

const prefix = (title: string) =>
  title.includes(":") ? title.slice(0, title.indexOf(":")).trim() : "Other";

/** Open observations per title prefix, e.g. "Tutoring 9 (3 to-test)". */
export function openObservations(obs: Observation[]): string {
  const groups = new Map<string, { open: number; toTest: number }>();
  for (const o of obs.filter((o) => o.state === "OPEN")) {
    const g = groups.get(prefix(o.title)) ?? { open: 0, toTest: 0 };
    g.open++;
    if (o.labels.includes("to-test")) g.toTest++;
    groups.set(prefix(o.title), g);
  }
  if (groups.size === 0) return "none open";
  return [...groups]
    .map(
      ([p, g]) => `${p} ${g.open}${g.toTest ? ` (${g.toTest} to-test)` : ""}`,
    )
    .join(", ");
}

/** What runs showed since a time: gone (closed), came back, new. */
export function observationsSince(obs: Observation[], since: string) {
  const after = (t: string | null) => t !== null && t > since;
  const nums = (list: Observation[]) => list.map((o) => o.number);
  return {
    gone: nums(obs.filter((o) => o.state === "CLOSED" && after(o.closedAt))),
    back: nums(
      obs.filter((o) =>
        o.comments.some(
          (c) => after(c.createdAt) && /^Came back after/i.test(c.body),
        ),
      ),
    ),
    fresh: nums(obs.filter((o) => after(o.createdAt))),
  };
}

export type Rating = { at: string; rating: number; course: string };
export type Pr = {
  number: number;
  title: string;
  preview?: string;
  labels: string[];
};
export type Issue = { number: number; title: string; body: string };

export type Brief = {
  since: string;
  firstRun: boolean;
  now: NowItem[];
  milestones: Milestone[];
  changes: string[];
  ratings: Rating[] | string;
  observations: Observation[];
  prs: Pr[];
  /** Open `maintainer` issues: test runs and decisions. */
  maintainer: Issue[];
  merged: { number: number; title: string }[];
  roadmapAdded: string[];
  due: string[];
  inbox: number[];
};

const cut = (s: string, n: number) =>
  s.length > n ? `${s.slice(0, n - 1)}…` : s;
const refs = (ns: number[]) =>
  ns.length ? ns.map((n) => `#${n}`).join(" ") : "none";

/** The briefing, about 40 lines. */
export function renderBrief(b: Brief): string[] {
  const out: string[] = [];
  for (const item of b.now) {
    const m = b.milestones.find((e) => e.title === item.name);
    out.push(`GOAL  ${item.name}`, `  done when     ${item.doneWhen}`);
    out.push(
      `  milestone     ${m ? `${m.openIssues} open, ${m.closedIssues} closed issues` : "none yet"}`,
    );
  }
  if (b.now.length === 0) out.push("GOAL  ROADMAP.md has no Now item");
  out.push(
    `  ratings       ${
      typeof b.ratings === "string"
        ? b.ratings
        : b.ratings.length
          ? b.ratings
              .map(
                (r) => `${r.rating} ${r.at.slice(5, 10)} ${cut(r.course, 20)}`,
              )
              .join(" · ")
          : "no rated Study session yet"
    }`,
    `  observations  ${openObservations(b.observations)}`,
    ...b.changes.map((c) => `  ${c}`),
    "",
    "YOUR TURN",
  );
  for (const pr of b.prs) {
    const flags = [
      pr.labels.includes("maintainer") && "blocked",
      pr.labels.includes("ready-for-agent") && "queued",
    ].filter(Boolean);
    out.push(
      `  PR #${pr.number} ${cut(pr.title, 60)}${flags.length ? ` [${flags.join(", ")}]` : ""}`,
      `    ${pr.preview ?? "no preview yet"}`,
    );
  }
  if (b.prs.length === 0) out.push("  no PR waits for you");
  for (const i of b.maintainer) {
    if (i.title.startsWith("Test run:")) {
      const targets = i.body.match(/^- Targets #\d+/gm)?.length ?? 0;
      out.push(
        `  test run #${i.number} ${i.title.slice(9).trim()}: ${targets} targets, watch for`,
      );
      for (const w of i.body.matchAll(/^- Watch for[^:]*:\s*(.+)$/gm))
        out.push(`    - ${cut(w[1]!, 90)}`);
    } else out.push(`  decision #${i.number} ${cut(i.title, 70)}`);
  }
  out.push(
    "",
    `SINCE ${b.since.slice(0, 16).replace("T", " ")}${b.firstRun ? " (first briefing: the last 7 days)" : ""}`,
    `  built         ${b.merged.length} PRs`,
    ...b.merged.slice(0, 6).map((p) => `    #${p.number} ${cut(p.title, 70)}`),
    ...(b.merged.length > 6 ? [`    and ${b.merged.length - 6} more`] : []),
  );
  const s = observationsSince(b.observations, b.since);
  out.push(
    `  runs          gone ${refs(s.gone)} · came back ${refs(s.back)} · new ${refs(s.fresh)}`,
  );
  if (b.roadmapAdded.length) {
    out.push("  ROADMAP.md changed, new lines:");
    out.push(...b.roadmapAdded.slice(0, 5).map((l) => `    + ${cut(l, 90)}`));
  }
  out.push(
    "",
    "DUE",
    ...b.due,
    "",
    `INBOX  ${b.inbox.length} issues: ${refs(b.inbox)}`,
  );
  return out;
}

// --- Reading GitHub, git and staging -------------------------------------

function run(cmd: string, args: string[]): string {
  return execFileSync(cmd, args, { encoding: "utf8" }).trim();
}
const gh = (args: string[]) => run("gh", args);
const git = (args: string[]) => run("git", args);
const json = <T>(args: string[]): T => JSON.parse(gh(args)) as T;

function milestones(): Milestone[] {
  return json<
    {
      number: number;
      title: string;
      description: string | null;
      state: "open" | "closed";
      open_issues: number;
      closed_issues: number;
    }[]
  >(["api", "repos/{owner}/{repo}/milestones?state=all&per_page=100"]).map(
    (m) => ({
      number: m.number,
      title: m.title,
      description: m.description ?? "",
      state: m.state,
      openIssues: m.open_issues,
      closedIssues: m.closed_issues,
    }),
  );
}

function applyChange(c: MilestoneChange): void {
  const fields = [
    ...(c.number === undefined ? ["-f", `title=${c.title}`] : []),
    ...(c.description !== undefined
      ? ["-f", `description=${c.description}`]
      : []),
    ...(c.state ? ["-f", `state=${c.state}`] : []),
  ];
  gh(
    c.number === undefined
      ? [
          "api",
          "--method",
          "POST",
          "repos/{owner}/{repo}/milestones",
          ...fields,
        ]
      : [
          "api",
          "--method",
          "PATCH",
          `repos/{owner}/{repo}/milestones/${c.number}`,
          ...fields,
        ],
  );
}

async function ratings(env: NodeJS.ProcessEnv): Promise<Rating[] | string> {
  const email = env.STAGING_MAINTAINER_EMAIL;
  if (!email) return "STAGING_MAINTAINER_EMAIL is not set in .env.local";
  try {
    const owner = await maintainerId(email, env);
    const rows = await queryStagingSql(
      `select coalesce(s.closed_at, s.ended_at, s.started_at) as at, s.rating, c.name as course
       from study_sessions s join courses c on c.id = s.course_id
       where s.owner = '${owner}' and s.rating is not null
       order by at desc limit 5`,
      env,
    );
    if (rows === "(no rows)") return [];
    return rows.split("\n").map((r) => JSON.parse(r) as Rating);
  } catch (error) {
    return `staging: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function preview(sha: string): string | undefined {
  const id = gh([
    "api",
    `repos/{owner}/{repo}/deployments?sha=${sha}&environment=Preview&per_page=1`,
    "--jq",
    ".[0].id // empty",
  ]);
  if (!id) return undefined;
  return (
    gh([
      "api",
      `repos/{owner}/{repo}/deployments/${id}/statuses?per_page=1`,
      "--jq",
      ".[0].environment_url // empty",
    ]) || undefined
  );
}

/** PRs that wait for the maintainer, with the filter of `waiting.sh`. */
function waitingPrs(): Pr[] {
  type Raw = {
    number: number;
    title: string;
    isDraft: boolean;
    headRefOid: string;
    author: { is_bot: boolean };
    labels: { name: string }[];
  };
  return json<Raw[]>([
    "pr",
    "list",
    "--state",
    "open",
    "--limit",
    "100",
    "--json",
    "number,title,isDraft,headRefOid,author,labels",
  ])
    .map((p) => ({ ...p, labels: p.labels.map((l) => l.name) }))
    .filter(
      (p) =>
        !p.author.is_bot && (!p.isDraft || p.labels.includes("maintainer")),
    )
    .sort((a, b) => a.number - b.number)
    .map((p) => ({
      number: p.number,
      title: p.title,
      labels: p.labels,
      preview: preview(p.headRefOid),
    }));
}

function mergedSince(iso: string) {
  return json<{ number: number; title: string; author: { is_bot: boolean } }[]>(
    [
      "pr",
      "list",
      "--state",
      "merged",
      "--search",
      `merged:>${iso}`,
      "--limit",
      "200",
      "--json",
      "number,title,author",
    ],
  ).filter((p) => !p.author.is_bot);
}

/** The newest `YYYY-MM-DD.md` report in a folder on `ref`. */
function newestReport(ref: string, dir: string): string | undefined {
  return git(["ls-tree", "--name-only", ref, `${dir}/`])
    .split("\n")
    .map((f) => /(\d{4}-\d{2}-\d{2})\.md$/.exec(f)?.[1])
    .filter((d): d is string => !!d)
    .sort()
    .at(-1);
}

function roadmapAdded(ref: string, since: string): string[] {
  const base = git(["rev-list", "-1", `--before=${since}`, ref]);
  if (!base) return [];
  return git(["diff", base, ref, "--", "ROADMAP.md"])
    .split("\n")
    .filter(
      (l) => l.startsWith("+") && !l.startsWith("+++") && l.slice(1).trim(),
    )
    .map((l) => l.slice(1).trim());
}

/** Gathers the facts, syncs the milestones unless `dry`, and renders the briefing. */
export async function brief(dry: boolean): Promise<string> {
  const root = git(["rev-parse", "--show-toplevel"]);
  const mark = path.join(
    path.resolve(root, git(["rev-parse", "--git-common-dir"])),
    "sitting-last",
  );
  const nowIso = new Date().toISOString();
  const firstRun = !existsSync(mark);
  const since = firstRun
    ? new Date(Date.now() - 7 * DAY).toISOString()
    : readFileSync(mark, "utf8").trim();

  let ref = "origin/main";
  try {
    git(["fetch", "-q", "origin", "main"]);
  } catch {
    ref = "HEAD";
  }
  const now = parseNow(git(["show", `${ref}:ROADMAP.md`]));
  let existing = milestones();
  const planned = planMilestones(now, existing);
  if (!dry && planned.length) {
    for (const c of planned) applyChange(c);
    existing = milestones();
  }

  const reality = newestReport(ref, "docs/reality-checks");
  const garden = newestReport(ref, "docs/garden");
  const readme = git(["log", "-1", "--format=%cI", ref, "--", "README.md"]);
  const gardenTime = garden
    ? git(["log", "-1", "--format=%cI", ref, "--", `docs/garden/${garden}.md`])
    : "";
  const observations = json<Observation[]>([
    "issue",
    "list",
    "--label",
    "observation",
    "--state",
    "all",
    "--limit",
    "200",
    "--json",
    "number,title,state,createdAt,closedAt,labels,comments",
  ]).map((o) => ({
    ...o,
    labels: (o.labels as unknown as { name: string }[]).map((l) => l.name),
  }));

  const brief: Brief = {
    since,
    firstRun,
    now,
    milestones: existing,
    changes: planned.map((c) =>
      dry ? `[dry, not made] ${describeChange(c)}` : describeChange(c),
    ),
    ratings: await ratings(process.env),
    observations,
    prs: waitingPrs(),
    maintainer: json<Issue[]>([
      "issue",
      "list",
      "--label",
      "maintainer",
      "--state",
      "open",
      "--json",
      "number,title,body",
    ]),
    merged: mergedSince(since),
    roadmapAdded: roadmapAdded(ref, since),
    due: dueLines({
      now: nowIso,
      retro: newestReport(ref, "docs/retros"),
      reality,
      mergedSinceReality: reality ? mergedSince(reality).length : 0,
      garden,
      codeChangedSinceGarden:
        !gardenTime ||
        git([
          "log",
          "--format=%h",
          `--since=${gardenTime}`,
          ref,
          "--",
          "src",
        ]) !== "",
      readme: readme || undefined,
      featsSinceReadme: readme
        ? mergedSince(readme).filter((p) => /^feat(\(|:|!)/.test(p.title))
            .length
        : 0,
    }),
    inbox: json<{ number: number }[]>([
      "issue",
      "list",
      "--label",
      "status: triage",
      "--state",
      "open",
      "--limit",
      "200",
      "--json",
      "number",
    ]).map((i) => i.number),
  };
  if (!dry) writeFileSync(mark, `${nowIso}\n`);
  return renderBrief(brief).join("\n");
}
