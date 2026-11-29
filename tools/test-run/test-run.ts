/**
 * Updates observations and the test run issue when a PR with a `## Test run`
 * section merges (.github/workflows/test-run.yml):
 *
 *   node tools/test-run/test-run.ts <pr> [--dry] [--section-file <file>]
 *
 * Each target that is an open observation gets `to-test` and a comment; the
 * open `maintainer` issue "Test run: <area>" lists each target and watch line
 * with the PR number, and is created when none is open. `--dry` prints what
 * would change. `--section-file` takes the section from a file instead of the
 * PR body, to back-fill a PR that merged without one.
 *
 * It runs on Node's type stripping in the workflow: no dependencies.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type TestRun = {
  area: "Tutoring" | "Map build";
  targets: number[];
  watches: string[];
};

/** The `## Test run` section of a PR body, or undefined when it has none or says `None`. */
export function parseTestRun(body: string): TestRun | undefined {
  const lines = body.replace(/\r/g, "").split("\n");
  const start = lines.findIndex((l) => /^##\s+Test run\s*$/i.test(l));
  if (start < 0) return undefined;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^##\s/.test(l));
  const section = (end < 0 ? rest : rest.slice(0, end))
    .map((l) => l.trim())
    .filter(Boolean);
  const first = section[0]?.replace(/[*_`]/g, "").trim().toLowerCase();
  const area =
    first === "tutoring"
      ? "Tutoring"
      : first === "map build"
        ? "Map build"
        : undefined;
  if (!area) return undefined;
  const targets: number[] = [];
  const watches: string[] = [];
  for (const line of section.slice(1)) {
    const t = /^[-*]?\s*Targets?\b(.*)$/i.exec(line);
    if (t) {
      for (const m of (t[1] ?? "").matchAll(/#(\d+)/g))
        targets.push(Number(m[1]));
      continue;
    }
    const w = /^[-*]?\s*Watch for:?\s*(.+)$/i.exec(line);
    if (w) watches.push((w[1] ?? "").trim());
  }
  return { area, targets: [...new Set(targets)], watches };
}

/** What the script needs from GitHub; tests fake it. */
export type Gh = {
  prBody(pr: number): string;
  issue(n: number): { labels: string[]; state: string; body: string };
  addLabel(n: number, label: string): void;
  comment(n: number, body: string): void;
  findOpenIssue(title: string, label: string): number | undefined;
  createIssue(title: string, body: string, label: string): number;
  setBody(n: number, body: string): void;
};

/** The lines a PR adds to the test run issue. */
export function testRunLines(pr: number, run: TestRun): string[] {
  return [
    ...run.targets.map((n) => `- Targets #${n} (fix in #${pr})`),
    ...run.watches.map((w) => `- Watch for (#${pr}): ${w}`),
  ];
}

/** Applies a test run section; returns what it did, one line each. */
export function applyTestRun(gh: Gh, pr: number, run: TestRun): string[] {
  const done: string[] = [];
  for (const n of run.targets) {
    const issue = gh.issue(n);
    if (issue.state !== "OPEN" || !issue.labels.includes("observation")) {
      done.push(`#${n}: not an open observation, left alone`);
      continue;
    }
    if (!issue.labels.includes("to-test")) {
      gh.addLabel(n, "to-test");
      gh.comment(n, `Fix merged in #${pr}; the next run on staging checks it.`);
      done.push(`#${n}: to-test and comment`);
    }
  }
  const title = `Test run: ${run.area}`;
  const lines = testRunLines(pr, run);
  if (lines.length === 0) return done;
  const open = gh.findOpenIssue(title, "maintainer");
  if (open === undefined) {
    const n = gh.createIssue(title, lines.join("\n"), "maintainer");
    done.push(`${title}: created as #${n} with ${lines.length} lines`);
  } else {
    const body = gh.issue(open).body;
    const fresh = lines.filter((l) => !body.includes(l));
    if (fresh.length > 0)
      gh.setBody(open, `${body.trimEnd()}\n${fresh.join("\n")}`);
    done.push(`${title}: #${open} gets ${fresh.length} lines`);
  }
  return done;
}

function gh(args: string[]): string {
  return execFileSync("gh", args, { encoding: "utf8" }).trim();
}

export const realGh: Gh = {
  prBody: (pr) =>
    gh(["pr", "view", String(pr), "--json", "body", "--jq", ".body"]),
  issue: (n) => {
    const j = JSON.parse(
      gh(["issue", "view", String(n), "--json", "labels,state,body"]),
    );
    return {
      labels: j.labels.map((l: { name: string }) => l.name),
      state: j.state,
      body: j.body ?? "",
    };
  },
  addLabel: (n, label) =>
    void gh(["issue", "edit", String(n), "--add-label", label]),
  comment: (n, body) =>
    void gh(["issue", "comment", String(n), "--body", body]),
  findOpenIssue: (title, label) => {
    const found: { number: number; title: string }[] = JSON.parse(
      gh([
        "issue",
        "list",
        "--label",
        label,
        "--state",
        "open",
        "--json",
        "number,title",
      ]),
    );
    return found.find((i) => i.title === title)?.number;
  },
  createIssue: (title, body, label) => {
    const url = gh([
      "issue",
      "create",
      "--title",
      title,
      "--body",
      body,
      "--label",
      label,
    ]);
    return Number(url.split("/").pop());
  },
  setBody: (n, body) => void gh(["issue", "edit", String(n), "--body", body]),
};

/** Reads like `realGh` and prints each write instead of making it. */
export function dryGh(real: Gh): Gh {
  const say = (s: string) => console.log(`[dry] ${s}`);
  return {
    ...real,
    addLabel: (n, l) => say(`#${n} add label ${l}`),
    comment: (n, b) => say(`#${n} comment: ${b}`),
    createIssue: (t, b, l) => {
      say(`create "${t}" [${l}]:\n${b}`);
      return 0;
    },
    setBody: (n, b) => say(`#${n} body gets:\n${b}`),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const pr = Number(args[0]);
  if (!Number.isInteger(pr)) {
    console.error("usage: test-run.ts <pr> [--dry] [--section-file <file>]");
    process.exit(1);
  }
  const fileAt = args.indexOf("--section-file");
  const body =
    fileAt >= 0
      ? readFileSync(args[fileAt + 1] ?? "", "utf8")
      : realGh.prBody(pr);
  const parsed = parseTestRun(body);
  if (!parsed) {
    console.log(`PR #${pr} has no Test run section.`);
  } else {
    const target = args.includes("--dry") ? dryGh(realGh) : realGh;
    for (const line of applyTestRun(target, pr, parsed)) console.log(line);
  }
}
