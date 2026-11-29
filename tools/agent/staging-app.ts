import { readdirSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { AgentError } from "./config";

type Env = Record<string, string | undefined>;

const ENV_NAMES = [
  "STAGING_APP_URL",
  "STAGING_AGENT_EMAIL",
  "STAGING_AGENT_PASSWORD",
  "VERCEL_PROTECTION_BYPASS",
] as const;

/**
 * The staging deployment and the agent's own Student account on it, from
 * `.env.local` (ADR 0036). Never the maintainer's account.
 */
export function stagingAppEnv(env: Env = process.env) {
  const missing = ENV_NAMES.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new AgentError(
      `Missing ${missing.join(", ")} in .env.local: the agent's staging account and the bypass secret (#489).`,
    );
  }
  const url = (env.STAGING_APP_URL as string).replace(/\/+$/, "");
  if (!/^https:\/\//.test(url)) {
    throw new AgentError("STAGING_APP_URL must start with https://.");
  }
  if (env.STAGING_AGENT_EMAIL === env.STAGING_MAINTAINER_EMAIL) {
    throw new AgentError(
      "STAGING_AGENT_EMAIL is the maintainer's account: the agent signs in with its own.",
    );
  }
  return {
    url,
    email: env.STAGING_AGENT_EMAIL as string,
    password: env.STAGING_AGENT_PASSWORD as string,
    /** For agent-browser's `--headers`, scoped to the staging origin; the cookie it sets carries later requests. */
    bypassHeaders: JSON.stringify({
      "x-vercel-protection-bypass": env.VERCEL_PROTECTION_BYPASS,
      "x-vercel-set-bypass-cookie": "true",
    }),
  };
}

/** A path on the app, or a full URL as given. */
export const targetUrl = (base: string, target: string) =>
  /^https?:\/\//.test(target)
    ? target
    : `${base}${target.startsWith("/") ? "" : "/"}${target}`;

/** `MASTERY_EXAMPLES_DIR`, default `~/mastery-examples`: one folder per example Course. */
export const examplesDir = (env: Env = process.env) =>
  env.MASTERY_EXAMPLES_DIR || path.join(os.homedir(), "mastery-examples");

/** Each example Course folder with its Material files and sizes, as text. */
export function listExamples(dir: string): string {
  let courses: string[];
  try {
    courses = readdirSync(dir).filter((name) =>
      statSync(path.join(dir, name)).isDirectory(),
    );
  } catch {
    throw new AgentError(
      `No example Materials at ${dir} (MASTERY_EXAMPLES_DIR, #489).`,
    );
  }
  if (courses.length === 0) return `${dir}: no example Courses`;
  return [
    dir,
    ...courses.sort().flatMap((course) => [
      `${course}/`,
      ...readdirSync(path.join(dir, course))
        .sort()
        .map((file) => {
          const kb = Math.ceil(
            statSync(path.join(dir, course, file)).size / 1024,
          );
          return `  ${file}  ${kb} KB`;
        }),
    ]),
  ].join("\n");
}
