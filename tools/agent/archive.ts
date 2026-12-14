import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";
import {
  type ArchivedCall,
  type ArchivedMaterial,
  type Manifest,
  mapBundle,
  nextCaseId,
} from "./archive-bundle";
import {
  appendNote,
  noCallsLine,
  type ArchivedRun,
  type Build,
  CASE_ID,
  type Flag,
  flagTarget,
  runsToArchive,
  type SessionFlag,
  sessionCaseOf,
  sessionFlagPlan,
} from "./archive-runs";
import { AgentError } from "./config";
import { fetchSnapshot, noKeys, observations, type Raw } from "./inspect";
import { fetchSessionSnapshot } from "./session-fetch";
import { sessionBundle } from "./session-bundle";
import { queryStaging, stagingEnv, writeStaging } from "./staging";

/**
 * `pnpm archive course <courseId> [--note "…"]`: keeps a Course's current map
 * build on staging as a case in the private cases repo (issue #383,
 * docs/agents/cases.md, ADR 0035). Reads staging and Langfuse only, writes the
 * bundle and pushes it to the cases repo's `main`, and copies the Material
 * files to the materials folder outside both repos.
 */

type Env = Record<string, string | undefined>;

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

export const casesDir = (env: Env) =>
  env.MASTERY_CASES_DIR ?? path.join(homedir(), "project-mastery-cases");
const materialsDir = (env: Env) =>
  env.MASTERY_MATERIALS_DIR ?? path.join(homedir(), "mastery-materials");

/** A path's real location, also for one that does not exist yet. */
function real(dir: string): string {
  const resolved = path.resolve(dir);
  return existsSync(resolved)
    ? realpathSync(resolved)
    : path.join(real(path.dirname(resolved)), path.basename(resolved));
}

const inside = (dir: string, root: string) => {
  const relative = path.relative(root, dir);
  return !relative.startsWith("..") && !path.isAbsolute(relative);
};

/**
 * Refuses to write unless the cases repo's `origin` is private and the cases
 * and materials folders lie outside this repo's tree. `visibility` is what
 * `gh repo view` reported for `origin`, null when it has none.
 */
export function checkCasesRepo(
  visibility: string | null,
  dirs: { cases: string; materials: string },
  repoRoots: string[],
): void {
  for (const [name, dir] of Object.entries(dirs)) {
    const root = repoRoots.find((r) => inside(dir, r));
    if (root)
      throw new AgentError(
        `The ${name} folder ${dir} lies inside this repo (${root}). Point MASTERY_${name.toUpperCase()}_DIR outside it.`,
      );
  }
  if (visibility === null)
    throw new AgentError(
      `The cases repo ${dirs.cases} has no GitHub origin. Clone the private cases repo there.`,
    );
  if (visibility !== "PRIVATE")
    throw new AgentError(
      `The cases repo's origin is ${visibility.toLowerCase()}, not private. Nothing was written.`,
    );
}

/** The origin's visibility as `gh` reports it, null without a GitHub origin. */
function originVisibility(dir: string): string | null {
  try {
    return execFileSync(
      "gh",
      ["repo", "view", "--json", "visibility", "--jq", ".visibility"],
      { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trim();
  } catch {
    return null;
  }
}

/** This repo's checkout and, for a worktree, the main checkout around it. */
function repoRoots(): string[] {
  const git = (args: string[]) =>
    execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8" }).trim();
  const common = git([
    "rev-parse",
    "--path-format=absolute",
    "--git-common-dir",
  ]);
  return [
    ...new Set([
      real(git(["rev-parse", "--show-toplevel"])),
      real(path.dirname(common)),
    ]),
  ];
}

/** Every row of a staging table query, 200 at a time. */
async function allRows<T>(query: string, env: Env): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 200) {
    const page = JSON.parse(
      await queryStaging(`${query}&limit=200&offset=${offset}`, env),
    ) as T[];
    rows.push(...page);
    if (page.length < 200) return rows;
  }
}

const EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/**
 * Downloads each Material's file from staging storage, names it by its sha256
 * and copies it to the materials folder, once.
 */
async function copyMaterials(
  courseId: string,
  dir: string,
  env: Env,
): Promise<ArchivedMaterial[]> {
  const { url, secretKey } = stagingEnv(env);
  const rows = await allRows<{
    id: string;
    media_type: string;
    storage_path: string;
    pages_total: number | null;
    language: string | null;
  }>(
    `materials?course_id=eq.${courseId}&select=id,media_type,storage_path,pages_total,language&order=position`,
    env,
  );
  mkdirSync(dir, { recursive: true });
  const materials: ArchivedMaterial[] = [];
  for (const row of rows) {
    const response = await fetch(
      `${url}/storage/v1/object/course-files/${row.storage_path.split("/").map(encodeURIComponent).join("/")}`,
      { headers: { apikey: secretKey, Authorization: `Bearer ${secretKey}` } },
    );
    if (!response.ok)
      throw new AgentError(
        `Staging storage returned ${response.status} for Material ${row.id}: ${(await response.text()).slice(0, 300)}`,
      );
    const bytes = Buffer.from(await response.arrayBuffer());
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const file = path.join(
      dir,
      `${sha256}.${EXTENSIONS[row.media_type] ?? "bin"}`,
    );
    // The name is the hash of these bytes, so rewriting an existing file is harmless.
    writeFileSync(file, bytes);
    materials.push({
      id: row.id,
      sha256,
      mediaType: row.media_type,
      pagesTotal: row.pages_total,
      language: row.language,
    });
  }
  return materials;
}

/** Every model call in Langfuse that `filter` selects, with input and output. */
async function allObservations(filter: object, env: Env): Promise<Raw[]> {
  const raws: Raw[] = [];
  let cursor: string | undefined;
  do {
    const page = await observations(
      env,
      [
        {
          type: "stringOptions",
          column: "type",
          operator: "any of",
          value: ["GENERATION", "EMBEDDING"],
        },
        filter,
      ],
      "core,basic,usage,model,metadata,io",
      cursor,
      100,
    );
    if (!page) throw new AgentError(noKeys);
    raws.push(...page.data);
    cursor =
      page.data.length === 100 ? (page.meta.cursor ?? undefined) : undefined;
  } while (cursor);
  return raws;
}

const git = (dir: string, args: string[]) =>
  execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: "pipe" });

type Bundle = { manifest: Manifest; run: object; calls: ArchivedCall[] };

/**
 * Checks the cases repo, reads what `collect` needs, then writes the bundle
 * it assembles as a case, commits and pushes it to the cases repo, and
 * returns the case id with the bundle's files and sizes.
 */
async function archiveCase(
  kind: "map" | "session",
  env: Env,
  collect: (dirs: { materials: string }) => Promise<{
    courseName: string;
    materials: number;
    assemble: (caseId: string, archivedAt: string) => Bundle;
  }>,
): Promise<{ caseId: string; report: string; calls: number }> {
  const dirs = {
    cases: real(casesDir(env)),
    materials: real(materialsDir(env)),
  };
  checkCasesRepo(
    existsSync(dirs.cases) ? originVisibility(dirs.cases) : null,
    dirs,
    repoRoots(),
  );
  const { courseName, materials, assemble } = await collect(dirs);

  const now = new Date();
  const root = path.join(dirs.cases, "cases");
  const caseId = nextCaseId(
    existsSync(root) ? readdirSync(root) : [],
    now.toISOString().slice(0, 10),
    kind,
  );
  const bundle = assemble(caseId, now.toISOString());
  const dir = path.join(root, caseId);
  mkdirSync(dir, { recursive: true });
  const files = {
    "manifest.json": `${JSON.stringify(bundle.manifest, null, 2)}\n`,
    "run.json.gz": gzipSync(JSON.stringify(bundle.run)),
    "calls.jsonl.gz": gzipSync(
      bundle.calls.map((c) => JSON.stringify(c)).join("\n"),
    ),
  };
  const relative = path.relative(dirs.cases, dir);
  try {
    for (const [name, content] of Object.entries(files))
      writeFileSync(path.join(dir, name), content);
    git(dirs.cases, ["add", "--", relative]);
    git(dirs.cases, [
      "commit",
      "--quiet",
      "-m",
      `case ${caseId}: ${courseName}`,
      "--",
      relative,
    ]);
    git(dirs.cases, ["push", "--quiet", "origin", "HEAD:main"]);
  } catch (error) {
    // A retry takes the same case id again; leave no half-written bundle behind.
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }

  const { calls } = bundle.manifest;
  const report = [
    `case ${caseId} pushed to the cases repo · ${calls.archived} calls${calls.missing ? `, ${calls.missing} missing` : ""} · ${materials} Materials in ${dirs.materials}`,
    ...Object.keys(files).map(
      (name) =>
        `  ${relative}/${name} ${statSync(path.join(dir, name)).size} bytes`,
    ),
    // Placeholder until `pnpm leak-guard` exists (#382): then refresh the quote fingerprints here.
    "quote fingerprints not refreshed",
  ].join("\n");
  return { caseId, report, calls: calls.archived };
}

/** Archives a Course's current map build as a case. */
export async function archiveCourse(
  courseId: string,
  note: string | null,
  env: Env = process.env,
): Promise<string> {
  return (await courseCase(courseId, note, env)).report;
}

function courseCase(courseId: string, note: string | null, env: Env) {
  return archiveCase("map", env, async (dirs) => {
    const snapshot = await fetchSnapshot(courseId, env);
    const chunks = await allRows<{ id: string; markdown: string }>(
      `chunks?course_id=eq.${courseId}&select=id,markdown&order=id`,
      env,
    );
    const materials = await copyMaterials(courseId, dirs.materials, env);
    const observations = await allObservations(
      {
        type: "stringObject",
        column: "metadata",
        key: "courseId",
        operator: "=",
        value: courseId,
      },
      env,
    );
    return {
      courseName: snapshot.course.name,
      materials: materials.length,
      assemble: (caseId, archivedAt) =>
        mapBundle({
          caseId,
          note,
          archivedAt,
          snapshot,
          chunks,
          materials,
          observations,
        }),
    };
  });
}

/** Archives a session as a case. */
async function archiveSession(
  sessionId: string,
  note: string | null,
  env: Env = process.env,
): Promise<string> {
  return (await sessionCase(sessionId, note, env)).report;
}

function sessionCase(sessionId: string, note: string | null, env: Env) {
  return archiveCase("session", env, async (dirs) => {
    const snapshot = await fetchSessionSnapshot(sessionId, (query) =>
      allRows(query, env),
    );
    const materials = await copyMaterials(
      snapshot.course.id,
      dirs.materials,
      env,
    );
    const observations = await allObservations(
      {
        type: "stringObject",
        column: "metadata",
        key: "courseId",
        operator: "=",
        value: snapshot.course.id,
      },
      env,
    );
    return {
      courseName: snapshot.course.name,
      materials: materials.length,
      assemble: (caseId, archivedAt) =>
        sessionBundle({
          caseId,
          note,
          archivedAt,
          snapshot,
          materials,
          observations,
        }),
    };
  });
}

/** The maintainer's account on staging: `STAGING_MAINTAINER_EMAIL`'s user id. */
export async function maintainerId(email: string, env: Env): Promise<string> {
  const { url, secretKey } = stagingEnv(env);
  for (let page = 1; ; page++) {
    const response = await fetch(
      `${url}/auth/v1/admin/users?page=${page}&per_page=200`,
      { headers: { apikey: secretKey, Authorization: `Bearer ${secretKey}` } },
    );
    if (!response.ok)
      throw new AgentError(
        `Staging auth returned ${response.status}: ${(await response.text()).slice(0, 300)}`,
      );
    const { users } = (await response.json()) as {
      users: Array<{ id: string; email?: string }>;
    };
    const found = users.find(
      (u) => u.email?.toLowerCase() === email.toLowerCase(),
    );
    if (found) return found.id;
    if (users.length < 200)
      throw new AgentError(`No user ${email} on staging.`);
  }
}

/** The runs the cases repo already keeps, read from the manifests. */
function archivedRuns(env: Env): ArchivedRun[] {
  const root = path.join(real(casesDir(env)), "cases");
  if (!existsSync(root)) return [];
  return readdirSync(root).flatMap((id) => {
    if (!existsSync(path.join(root, id, "manifest.json"))) return [];
    const m = readManifest(id, env);
    return [
      {
        caseId: id,
        kind: m.kind,
        courseId: m.course.id,
        sessionId: m.session?.id ?? null,
        startedAt: m.run.startedAt,
        finishedAt: m.run.finishedAt,
      },
    ];
  });
}

const manifestFile = (caseId: string, env: Env) =>
  path.join(real(casesDir(env)), "cases", caseId, "manifest.json");

/** A case's manifest, read from the cases repo. */
export function readManifest(caseId: string, env: Env): Manifest {
  let text: string;
  try {
    text = readFileSync(manifestFile(caseId, env), "utf8");
  } catch {
    throw new AgentError(`No case ${caseId}.`);
  }
  return JSON.parse(text) as Manifest;
}

/** Writes a case's manifest, commits it as `message` and pushes the cases repo's `main`. */
export function writeManifest(
  caseId: string,
  manifest: Manifest,
  message: string,
  env: Env,
): void {
  if (!CASE_ID.test(caseId)) throw new AgentError(`Not a case id: ${caseId}`);
  const dir = real(casesDir(env));
  const relative = path.join("cases", caseId, "manifest.json");
  writeFileSync(
    path.join(dir, relative),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  git(dir, ["add", "--", relative]);
  git(dir, ["commit", "--quiet", "-m", message, "--", relative]);
  git(dir, ["push", "--quiet", "origin", "HEAD:main"]);
}

/** Adds a flag's note to the case's manifest, commits and pushes. */
function appendCaseNote(caseId: string, flagNote: string, env: Env): void {
  if (!CASE_ID.test(caseId)) throw new AgentError(`Not a case id: ${caseId}`);
  const manifest = readManifest(caseId, env);
  writeManifest(
    caseId,
    { ...manifest, note: appendNote(manifest.note, flagNote) },
    `case ${caseId}: note from Send to developer`,
    env,
  );
}

/** Adds each unmarked flag's note to its case and marks the flag. One line per flag. */
async function noteFlags(env: Env): Promise<string[]> {
  const flags = await allRows<Flag>(
    "developer_flags?case_id=is.null&chat_id=is.null&session_id=is.null&select=id,course_id,note,started_at,finished_at&order=created_at",
    env,
  );
  const cases = archivedRuns(env);
  const lines: string[] = [];
  for (const flag of flags) {
    const label = `flag on the build of Course ${flag.course_id ?? "(deleted)"}`;
    const todo = flagTarget(flag, cases);
    if (todo.action === "lost") {
      lines.push(`${label}: lost, its Course was deleted`);
      continue;
    }
    if (todo.action === "wait") {
      lines.push(`${label}: waits, ${todo.reason}`);
      continue;
    }
    try {
      if (flag.note.trim()) appendCaseNote(todo.caseId, flag.note, env);
      await writeStaging(
        `PATCH developer_flags?id=eq.${flag.id}`,
        JSON.stringify({ case_id: todo.caseId }),
        env,
      );
      lines.push(`${label}: note added to case ${todo.caseId}`);
    } catch (error) {
      lines.push(
        `${label}: failed, ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  return lines;
}

/**
 * Archives each session a flag names that has no case, then adds each unmarked
 * flag's note to its session's case and marks the flag. `run` archives one
 * and reports it. One line per flag.
 */
async function noteSessionFlags(
  env: Env,
  run: (
    label: string,
    archiveOne: () => Promise<{ caseId: string; calls: number }>,
  ) => Promise<void>,
): Promise<string[]> {
  const flags = await allRows<SessionFlag>(
    "developer_flags?case_id=is.null&session_id=not.is.null&select=id,course_id,session_id,note&order=created_at",
    env,
  );
  for (const sessionId of sessionFlagPlan(flags, archivedRuns(env)).toArchive)
    await run(`session ${sessionId}`, () => sessionCase(sessionId, null, env));
  const cases = archivedRuns(env);
  const lines: string[] = [];
  for (const flag of flags) {
    const label = `flag on session ${flag.session_id}`;
    const caseId = sessionCaseOf(flag, cases);
    if (!caseId) {
      lines.push(`${label}: waits, no case keeps it`);
      continue;
    }
    try {
      if (flag.note.trim()) appendCaseNote(caseId, flag.note, env);
      await writeStaging(
        `PATCH developer_flags?id=eq.${flag.id}`,
        JSON.stringify({ case_id: caseId }),
        env,
      );
      lines.push(`${label}: note added to case ${caseId}`);
    } catch (error) {
      lines.push(
        `${label}: failed, ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  return lines;
}

/**
 * `pnpm archive runs`: archives each finished map build of the maintainer's
 * Courses that has no
 * case, then adds the notes of **Send to developer** flags to their cases.
 */
async function archiveRuns(env: Env): Promise<string> {
  const email = env.STAGING_MAINTAINER_EMAIL;
  if (!email)
    return "STAGING_MAINTAINER_EMAIL is not set in .env.local: nothing was archived.";
  const owner = await maintainerId(email, env);
  const builds = await allRows<Build>(
    `knowledge_map_builds?owner=eq.${owner}&select=course_id,started_at,finished_at&order=started_at`,
    env,
  );
  const todo = runsToArchive(builds, archivedRuns(env));
  const lines: string[] = [];
  const run = async (
    label: string,
    archiveOne: () => Promise<{ caseId: string; calls: number }>,
  ) => {
    try {
      const { caseId, calls } = await archiveOne();
      lines.push(`${label}: case ${caseId}`);
      const empty = noCallsLine(caseId, calls);
      if (empty) lines.push(empty);
    } catch (error) {
      lines.push(
        `${label}: failed, ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };
  for (const courseId of todo)
    await run(`build of Course ${courseId}`, () =>
      courseCase(courseId, null, env),
    );
  lines.push(...(await noteSessionFlags(env, run)));
  lines.push(...(await noteFlags(env)));
  return lines.length ? lines.join("\n") : "no runs waiting";
}

const USAGE =
  'Usage: pnpm archive course <courseId> [--note "…"] | session <sessionId> [--note "…"] | runs';

/** `pnpm archive course <courseId> [--note "…"]`, `pnpm archive runs`. */
export async function archive(
  args: string[],
  env: Env = process.env,
): Promise<string> {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: { note: { type: "string" } },
  });
  const [kind, id] = positionals;
  if (kind === "runs") return archiveRuns(env);
  if (!id) throw new AgentError(USAGE);
  const note = values.note ?? null;
  if (kind === "course") return archiveCourse(id, note, env);
  if (kind === "session") return archiveSession(id, note, env);
  throw new AgentError(USAGE);
}
