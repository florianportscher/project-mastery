/**
 * A daily copy of the staging project on this machine (ADR 0035):
 *
 *   pnpm -s staging-backup                    one backup now
 *   pnpm -s staging-backup install            every day
 *   pnpm -s staging-backup restore <folder>   put one back
 *
 * `install` copies this file next to the backups, so the timer does not depend
 * on a checkout. That is why it imports nothing but Node and no other file.
 */
import { spawn } from "node:child_process";
import {
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KEEP = 30;
const PARTIAL = ".partial";
const FILES = "files";
const SCRIPT = "backup.mts";
const PAGE = 1000;
/** Must be at least the major version of the staging database. */
const PG_IMAGE = "postgres:17-alpine";
const UNIT = "project-mastery-staging-backup";

type Env = Record<string, string | undefined>;

export interface StoredFile {
  bucket: string;
  path: string;
  size: number;
  etag: string;
  contentType: string;
  /** Its name in the `files` folder. */
  file: string;
}

interface Project {
  url: string;
  secretKey: string;
  fetchFn: typeof fetch;
}

function required(env: Env, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Missing ${name} in .env.local.`);
  return value;
}

async function request(
  project: Project,
  route: string,
  init: RequestInit = {},
): Promise<Response> {
  const response = await project.fetchFn(`${project.url}${route}`, {
    ...init,
    headers: {
      apikey: project.secretKey,
      Authorization: `Bearer ${project.secretKey}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) {
    throw new Error(`${route} answered ${response.status}`);
  }
  return response;
}

const encodePath = (name: string) =>
  name.split("/").map(encodeURIComponent).join("/");

/**
 * The name a stored file has in the backup. It holds the version, so a file
 * that was replaced on staging never overwrites the earlier copy, and it is
 * flat, because a path on staging can be a file and a folder at once.
 */
export function localName(bucket: string, name: string, etag: string): string {
  return `${encodeURIComponent(`${bucket}/${name}`)}@${etag}`;
}

interface ListEntry {
  name: string;
  id: string | null;
  metadata: { size: number; eTag: string; mimetype: string } | null;
}

async function listFolder(
  project: Project,
  bucket: string,
  prefix: string,
): Promise<StoredFile[]> {
  const found: StoredFile[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const response = await request(
      project,
      `/storage/v1/object/list/${encodeURIComponent(bucket)}`,
      {
        method: "POST",
        body: JSON.stringify({
          prefix,
          limit: PAGE,
          offset,
          sortBy: { column: "name", order: "asc" },
        }),
      },
    );
    const entries = (await response.json()) as ListEntry[];
    for (const entry of entries) {
      const name = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id === null) {
        found.push(...(await listFolder(project, bucket, name)));
      } else if (entry.metadata) {
        const etag = entry.metadata.eTag.replace(/[^\w-]/g, "");
        found.push({
          bucket,
          path: name,
          size: entry.metadata.size,
          etag,
          contentType: entry.metadata.mimetype,
          file: localName(bucket, name, etag),
        });
      } else {
        throw new Error("Storage listed a file without its size.");
      }
    }
    if (entries.length < PAGE) return found;
  }
}

async function listFiles(project: Project): Promise<StoredFile[]> {
  const response = await request(project, "/storage/v1/bucket");
  const buckets = (await response.json()) as { id: string }[];
  const files: StoredFile[] = [];
  for (const { id } of buckets) {
    files.push(...(await listFolder(project, id, "")));
  }
  return files;
}

const objectRoute = (stored: StoredFile) =>
  `/storage/v1/object/${encodeURIComponent(stored.bucket)}/${encodePath(stored.path)}`;

/** Downloads every file that is not here yet. Returns all of them. */
async function backUpFiles(
  project: Project,
  folder: string,
): Promise<{ files: StoredFile[]; downloaded: number }> {
  mkdirSync(folder, { recursive: true });
  const files = await listFiles(project);
  let downloaded = 0;
  for (const stored of files) {
    const target = path.join(folder, stored.file);
    // The size tells a copy that a hard stop of the machine cut off.
    if (existsSync(target) && statSync(target).size === stored.size) continue;
    const body = await request(project, objectRoute(stored));
    const bytes = Buffer.from(await body.arrayBuffer());
    if (bytes.length !== stored.size) {
      throw new Error(
        `A file arrived with ${bytes.length} of ${stored.size} bytes.`,
      );
    }
    writeFileSync(target + PARTIAL, bytes);
    renameSync(target + PARTIAL, target);
    downloaded++;
  }
  return { files, downloaded };
}

interface User {
  id: string;
  email?: string;
  email_confirmed_at?: string | null;
  user_metadata?: object;
  app_metadata?: object;
}

/** Every account with its id, which all rows point to. Passwords can't be read. */
async function listUsers(project: Project): Promise<User[]> {
  const users: User[] = [];
  for (let page = 1; ; page++) {
    const response = await request(
      project,
      `/auth/v1/admin/users?page=${page}&per_page=${PAGE}`,
    );
    const body = (await response.json()) as { users: User[] };
    users.push(...body.users);
    if (body.users.length < PAGE) return users;
  }
}

/** The complete backups that are too old to keep, given all folder names. */
export function expired(names: string[], keep = KEEP): string[] {
  return names
    .filter((name) => /^\d{4}-\d{2}-\d{2}T[\d-]+Z$/.test(name))
    .sort()
    .reverse()
    .slice(keep);
}

/** Runs a command with files as its input and output. Returns nothing it printed. */
function run(
  command: string[],
  options: { env?: Env; stdin?: string; stdout?: string } = {},
): Promise<void> {
  const [program = "", ...args] = command;
  const input = options.stdin ? openSync(options.stdin, "r") : "ignore";
  const output = options.stdout ? openSync(options.stdout, "w") : "ignore";
  return new Promise<void>((resolve, reject) => {
    const child = spawn(program, args, {
      env: { ...process.env, ...options.env },
      stdio: [input, output, "inherit"],
    });
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`${program} ${args[0]} ended with code ${code}.`)),
    );
  }).finally(() => {
    if (typeof input === "number") closeSync(input);
    if (typeof output === "number") closeSync(output);
  });
}

const DOCKER = ["docker", "run", "--rm", "-i", "--network", "host"];

/** The tables and rows of `public`, read by the role that can only read. */
async function dumpDatabase(databaseUrl: string, target: string) {
  await run(
    [
      ...DOCKER,
      "-e",
      "DB_URL",
      PG_IMAGE,
      "sh",
      "-c",
      'exec pg_dump "$DB_URL" --format=custom --schema=public --no-owner',
    ],
    { env: { DB_URL: databaseUrl }, stdout: target },
  );
  // Reads the dump back, so a cut-off file fails today and not at the restore.
  await run([...DOCKER, PG_IMAGE, "pg_restore", "--file=/dev/null"], {
    stdin: target,
  });
}

/**
 * Replaces the rows of every table in the dump, in one transaction: when the
 * tables no longer fit the dump, nothing changes. `replica` turns off foreign
 * keys and triggers, which would depend on the order and rewrite rows. Accounts
 * newer than the backup get their profile back, as the signup trigger made it.
 */
const RESTORE_ROWS = `set -e
cat > /tmp/dump
pg_restore --list /tmp/dump | sed -n 's/.* TABLE DATA public \\([^ ]*\\) .*/truncate public."\\1" cascade;/p' > /tmp/empty.sql
pg_restore --data-only --file=/tmp/rows.sql /tmp/dump
exec psql "$DB_URL" --quiet --output=/dev/null --set=ON_ERROR_STOP=1 --single-transaction \\
  --command='set session_replication_role = replica; set client_min_messages = warning' --file=/tmp/empty.sql --file=/tmp/rows.sql \\
  --command="insert into public.profiles (id, display_name) select id, left(nullif(trim(raw_user_meta_data ->> 'display_name'), ''), 100) from auth.users on conflict (id) do nothing"`;

function loadRows(databaseUrl: string, dump: string) {
  return run([...DOCKER, "-e", "DB_URL", PG_IMAGE, "sh", "-c", RESTORE_ROWS], {
    env: { DB_URL: databaseUrl },
    stdin: dump,
  });
}

/** Whether a connection string belongs to the project with this API URL. */
export function sameProject(apiUrl: string, databaseUrl: string): boolean {
  const { hostname } = new URL(apiUrl);
  const database = new URL(databaseUrl);
  const ref = /^([a-z0-9]+)\.supabase\.co$/.exec(hostname)?.[1];
  if (!ref) return database.hostname === hostname;
  return (
    database.hostname === `db.${ref}.supabase.co` ||
    (database.hostname.endsWith(".pooler.supabase.com") &&
      database.username.endsWith(`.${ref}`))
  );
}

function projectOf(env: Env, fetchFn: typeof fetch): Project {
  return {
    url: required(env, "STAGING_SUPABASE_URL").replace(/\/+$/, ""),
    secretKey: required(env, "STAGING_SUPABASE_SECRET_KEY"),
    fetchFn,
  };
}

/**
 * Puts one backup back: missing accounts with their old id and no password,
 * then the rows, then files that are missing or were replaced. The database URL needs a role that can
 * write, which this machine does not keep.
 */
export async function restore(
  folder: string,
  env: Env = process.env,
  {
    fetchFn = fetch,
    load = loadRows,
  }: { fetchFn?: typeof fetch; load?: typeof loadRows } = {},
): Promise<string> {
  const databaseUrl = env.RESTORE_DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "Set RESTORE_DATABASE_URL to the connection string of the role postgres (Supabase dashboard > Connect).",
    );
  }
  const project = projectOf(env, fetchFn);
  if (!sameProject(project.url, databaseUrl)) {
    throw new Error(
      "RESTORE_DATABASE_URL belongs to another project than STAGING_SUPABASE_URL. Nothing was changed.",
    );
  }
  const read = <T>(name: string) =>
    JSON.parse(readFileSync(path.join(folder, name), "utf8")) as T;

  const present = new Set((await listUsers(project)).map(({ id }) => id));
  const users = read<User[]>("users.json").filter(({ id }) => !present.has(id));
  for (const user of users) {
    await request(project, "/auth/v1/admin/users", {
      method: "POST",
      body: JSON.stringify({
        id: user.id,
        email: user.email,
        user_metadata: user.user_metadata,
        app_metadata: user.app_metadata,
        email_confirm: Boolean(user.email_confirmed_at),
      }),
    });
  }

  await load(databaseUrl, path.join(folder, "public.dump"));

  // The name in the backup holds the version, so a replaced file differs.
  const stored = new Set((await listFiles(project)).map(({ file }) => file));
  const files = read<StoredFile[]>("files.json").filter(
    ({ file }) => !stored.has(file),
  );
  for (const file of files) {
    await request(project, objectRoute(file), {
      method: "POST",
      headers: { "Content-Type": file.contentType, "x-upsert": "true" },
      body: readFileSync(path.join(folder, "..", FILES, file.file)),
    });
  }
  return `restored all rows, ${users.length} missing users and ${files.length} missing or replaced files`;
}

export async function backUp(
  root: string,
  env: Env = process.env,
  {
    fetchFn = fetch,
    dump = dumpDatabase,
    now = new Date(),
  }: { fetchFn?: typeof fetch; dump?: typeof dumpDatabase; now?: Date } = {},
): Promise<string> {
  const databaseUrl = required(env, "STAGING_DATABASE_URL");
  const project = projectOf(env, fetchFn);
  mkdirSync(root, { recursive: true });
  chmodSync(root, 0o700);
  for (const name of readdirSync(root)) {
    if (name.endsWith(PARTIAL))
      rmSync(path.join(root, name), { recursive: true });
  }

  const name = now
    .toISOString()
    .replace(/\.\d+Z$/, "Z")
    .replaceAll(":", "-");
  const folder = path.join(root, name);
  const partial = folder + PARTIAL;
  mkdirSync(partial);
  await dump(databaseUrl, path.join(partial, "public.dump"));
  const users = await listUsers(project);
  writeFileSync(
    path.join(partial, "users.json"),
    JSON.stringify(users, null, 2),
  );
  const { files, downloaded } = await backUpFiles(
    project,
    path.join(root, FILES),
  );
  writeFileSync(
    path.join(partial, "files.json"),
    JSON.stringify(files, null, 2),
  );
  renameSync(partial, folder);

  for (const old of expired(readdirSync(root))) {
    rmSync(path.join(root, old), { recursive: true });
  }
  const size = Math.ceil(
    statSync(path.join(folder, "public.dump")).size / 1024,
  );
  return `${folder}: database ${size} KB, ${users.length} users, ${files.length} files (${downloaded} new)`;
}

/** The systemd units: once a day, later when the machine was off at that time. */
export function units(node: string, root: string, envFile: string) {
  return {
    service: `[Unit]
Description=Backup of the Project Mastery staging project
StartLimitIntervalSec=20h
StartLimitBurst=5

[Service]
Type=oneshot
Environment="STAGING_BACKUP_DIR=${root}"
ExecStart="${node}" "--env-file=${envFile}" "${path.join(root, SCRIPT)}"
Restart=on-failure
RestartSec=15min
`,
    timer: `[Unit]
Description=Daily backup of the Project Mastery staging project

[Timer]
OnCalendar=*-*-* 12:00
Persistent=true

[Install]
WantedBy=timers.target
`,
  };
}

async function install(root: string, envFile: string) {
  if (!existsSync(envFile)) throw new Error(`${envFile} does not exist.`);
  mkdirSync(root, { recursive: true });
  copyFileSync(fileURLToPath(import.meta.url), path.join(root, SCRIPT));

  // fnm's alias outlives a Node update, the path of this process may not.
  const alias = path.join(
    homedir(),
    ".local/share/fnm/aliases/default/bin/node",
  );
  const node = existsSync(alias) ? alias : process.execPath;
  const { service, timer } = units(node, root, envFile);
  const folder = path.join(homedir(), ".config/systemd/user");
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, `${UNIT}.service`), service);
  writeFileSync(path.join(folder, `${UNIT}.timer`), timer);
  await run(["systemctl", "--user", "daemon-reload"]);
  await run(["systemctl", "--user", "enable", "--now", `${UNIT}.timer`]);
  return `${UNIT}.timer runs every day at 12:00 and writes to ${root}`;
}

if (import.meta.main) {
  const root =
    process.env.STAGING_BACKUP_DIR ??
    path.join(homedir(), "project-mastery-backups");
  const [command, folder] = process.argv.slice(2);
  const start = () => {
    if (command === undefined) return backUp(root);
    if (command === "install") {
      return install(root, path.join(homedir(), "project-mastery/.env.local"));
    }
    if (command === "restore" && folder) return restore(folder);
    return Promise.reject(
      new Error("Usage: staging-backup [install | restore <folder>]"),
    );
  };
  start().then(
    (line) => console.info(line),
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    },
  );
}
