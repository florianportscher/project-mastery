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
