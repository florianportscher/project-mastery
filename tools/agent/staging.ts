import postgres from "postgres";
import { AgentError } from "./config";

/**
 * The staging project for agents (ADR 0025): `staging-sql` reads, through a
 * Postgres role that can only read, and `staging-write` changes rows. These
 * commands do not work against the local stack, and never against production:
 * the URLs and the key come from the STAGING_ variables.
 */

const envNames = ["STAGING_SUPABASE_URL", "STAGING_SUPABASE_SECRET_KEY"];

type Env = Record<string, string | undefined>;

/**
 * A table or view name, optionally with a PostgREST query string. A slash is
 * refused, since it would reach `rpc/...` or a single row.
 */
const TABLE_PATH = /^[a-z_][a-z0-9_]*(\?\S*)?$/;

/** The staging project from `.env.local`. Refuses to run without both variables. */
export function stagingEnv(env: Env = process.env) {
  const url = env.STAGING_SUPABASE_URL;
  const secretKey = env.STAGING_SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    const missing = envNames.filter((name) => !env[name]);
    throw new AgentError(
      `Missing ${missing.join(" and ")} in .env.local. Set them from the staging project's API keys (Project URL and secret key).`,
    );
  }
  if (!/^https:\/\//.test(url)) {
    throw new AgentError("STAGING_SUPABASE_URL must start with https://.");
  }
  return { url: url.replace(/\/+$/, ""), secretKey };
}

const WRITE_METHODS = ["POST", "PATCH", "DELETE"] as const;
type WriteMethod = (typeof WRITE_METHODS)[number];

/**
 * The URL, method and body of one staging write, or a refusal. Tables only
 * (no `rpc/`), and PATCH and DELETE need a filter so one call cannot rewrite
 * or empty a whole table by accident.
 */
export function stagingWriteRequest(
  baseUrl: string,
  input: string,
  body: string | undefined,
): { url: URL; method: WriteMethod; body?: string } {
  const [rawMethod, target, ...rest] = input.trim().split(/\s+/);
  const method = rawMethod?.toUpperCase() as WriteMethod;
  if (!WRITE_METHODS.includes(method) || !target || rest.length > 0) {
    throw new AgentError(
      `Give "<POST|PATCH|DELETE> <table>?<params>", for example: agent staging-write "PATCH materials?id=eq.7" '{"name":"x"}'`,
    );
  }
  if (!TABLE_PATH.test(target)) {
    throw new AgentError(
      `"${target}" is not a table query. rpc/ functions and single-row paths are refused.`,
    );
  }
  const url = new URL(`${baseUrl}/rest/v1/${target}`);
  const filters = [...url.searchParams.keys()].filter(
    (key) => !["on_conflict", "columns", "select"].includes(key),
  );
  if (method !== "POST" && filters.length === 0) {
    throw new AgentError(
      `${method} needs a filter, for example ?id=eq.7, so it cannot touch every row.`,
    );
  }
  if (method === "DELETE") return { url, method };
  if (!body) {
    throw new AgentError(`${method} needs a JSON body as the second argument.`);
  }
  try {
    JSON.parse(body);
  } catch {
    throw new AgentError("The body is not valid JSON.");
  }
  return { url, method, body };
}

/**
 * Runs one write against the staging REST API with the secret key and returns
 * the affected rows as one line of JSON. `POST` with `on_conflict` upserts.
 */
export async function writeStaging(
  input: string,
  body: string | undefined,
  env: Env = process.env,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const { url, secretKey } = stagingEnv(env);
  const request = stagingWriteRequest(url, input, body);
  const upsert = request.url.searchParams.has("on_conflict");
  const response = await fetchFn(request.url, {
    method: request.method,
    headers: {
      apikey: secretKey,
      Authorization: `Bearer ${secretKey}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      Prefer: `return=representation${upsert ? ",resolution=merge-duplicates" : ""}`,
    },
    body: request.body,
  });
  const text = await response.text();
  if (!response.ok) {
    throw new AgentError(
      `Staging returned ${response.status}: ${text.slice(0, 500)}`,
    );
  }
  return text ? JSON.stringify(JSON.parse(text)) : "[]";
}

/** The most rows one SQL call prints. */
const SQL_ROW_LIMIT = 200;

/** Statements that only read. Anything else is refused before it reaches the database. */
const READ_STATEMENT = /^\s*(select|with|table|values|show|explain)\b/i;

/**
 * One read-only statement, or a refusal. A second statement after a `;` could
 * end the read-only transaction, so it is refused too.
 */
export function checkReadQuery(query: string): string {
  const trimmed = query.trim().replace(/;\s*$/, "");
  if (!READ_STATEMENT.test(trimmed)) {
    throw new AgentError(
      "staging-sql runs reads only: the query must start with select, with, table, values, show or explain.",
    );
  }
  if (trimmed.includes(";")) {
    throw new AgentError("staging-sql runs one statement at a time.");
  }
  return trimmed;
}

/**
 * The staging database's connection string from `.env.local`: a Postgres
 * role that can only read (ADR 0025). The role is the real guard; the read-only
 * transaction below is a second layer.
 */
export function stagingDatabaseUrl(env: Env = process.env): string {
  const url = env.STAGING_DATABASE_URL;
  if (!url) {
    throw new AgentError(
      "Missing STAGING_DATABASE_URL in .env.local. Set it to the connection string of the read-only staging role (ADR 0025).",
    );
  }
  if (!/^postgres(ql)?:\/\//.test(url)) {
    throw new AgentError("STAGING_DATABASE_URL must start with postgresql://.");
  }
  return url;
}

/**
 * One read-only query against the staging database, to print: at most
 * SQL_ROW_LIMIT rows, as one JSON line each, and says how many were left out.
 */
export async function queryStagingSql(
  query: string,
  env: Env = process.env,
): Promise<string> {
  const rows = await readStaging(query, env);
  const shown = rows.slice(0, SQL_ROW_LIMIT).map((row) => JSON.stringify(row));
  if (rows.length > SQL_ROW_LIMIT) {
    shown.push(
      `(${rows.length} rows, showing ${SQL_ROW_LIMIT}; add a LIMIT to the query)`,
    );
  }
  return shown.join("\n") || "(no rows)";
}

/** All rows of one read-only query against the staging database. */
export async function readStaging(
  query: string,
  env: Env = process.env,
): Promise<Record<string, unknown>[]> {
  const statement = checkReadQuery(query);
  const sql = postgres(stagingDatabaseUrl(env), {
    max: 1,
    connect_timeout: 15,
    onnotice: () => {},
  });
  try {
    return await sql.begin(async (tx) => {
      await tx`SET TRANSACTION READ ONLY`;
      await tx`SET LOCAL statement_timeout = '15s'`;
      return tx.unsafe(statement);
    });
  } catch (error) {
    if (error instanceof postgres.PostgresError) {
      throw new AgentError(`Staging database: ${error.message}`);
    }
    throw error;
  } finally {
    await sql.end();
  }
}
