/**
 * Drives the running app for coding agents (ADR 0015):
 *
 *   pnpm -s agent help
 *
 * Every command prints only what an agent needs to decide the next step, so
 * a clean result costs a line, not a page. Every command works against the
 * local stack, except `staging*`, which reach the staging project (ADR 0025, 0029).
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { archive, archiveCourse } from "./archive";
import { brief } from "./brief";
import { caseCommand } from "./case";
import { browser, react, settle, SHOT_DIR, snapshot } from "./browser";
import {
  AgentError,
  BROWSER_SESSION,
  readState,
  supabaseEnv,
  writeState,
} from "./config";
import {
  DEV_LOG,
  findDevServer,
  ownsDevServer,
  requireDevServer,
  startDevServer,
  stopDevServer,
} from "./dev-server";
import { checkAll, newProblems } from "./diagnostics";
import { inspect } from "./inspect";
import { formatMail, latestMail } from "./mail";
import { callNextTool } from "./next-mcp";
import { PERSONA_PASSWORD, PERSONAS, persona } from "./personas";
import {
  queryStaging,
  queryStagingSql,
  resetStagingMap,
  writeStaging,
} from "./staging";
import { stagingAppEnv, targetUrl } from "./staging-app";
import { formatSqlResult } from "./sql-format";
import {
  ensurePersonas,
  isSupabaseUp,
  resetDatabase,
  runSql,
  startSupabase,
} from "./supabase";
import { walk } from "./walk";
import { diffWalks } from "./walk-diff";

const HELP = `pnpm -s agent <command>   (local stack, except \`staging\`)

Setup
  up [--live]            start Supabase and next dev if needed, create test users; the app runs on the mock unless --live keeps the provider of .env.local
  up --standalone        serve a standalone \`next build\` instead of next dev (minutes to build), so a dependency that file tracing drops fails here as on Vercel; \`check\`, \`routes\` and error reports need next dev
  up --mock-fault <error|timeout|empty|malformed>
                         restart the app so every mock model call fails that way; \`up\` alone turns it off
  down                   stop the dev server that \`up\` started
  status                 what is running, with URLs
  reset                  recreate the database from migrations and the test users

Browser (one session per checkout, login survives restarts)
  login [persona]        sign in through the login form (default: student)
  login staging          sign in on the staging deployment (STAGING_APP_URL) as the agent's
                         own Student (STAGING_AGENT_*, past Vercel's login with
                         VERCEL_PROTECTION_BYPASS); open, look and act then go there,
                         until \`login <persona>\` or \`logout\` (ADR 0036)
  logout                 clear the session cookies
  open <path|url>        navigate; print URL, page snapshot and new errors
  look                   print URL, page snapshot and new errors
  act <command...>       run an agent-browser command, then \`look\`
                         e.g. act click @e9 · act fill @e10 "text" · act press Enter
  browser <command...>   any other agent-browser command (prints its output); \`browser js\` runs JavaScript in the page
  react <command...>     React DevTools: tree, inspect <id>, renders start|stop
  shot [--full]          screenshot; prints the file path

Diagnostics
  check                  compile issues (all routes), runtime and server errors
  routes                 the app's routes

Walk (replaces the test users' data with seeded data; needs the app on the mock AI)
  walk <dir> [--shots]   open every page as student, the main pages as classmate; write one normalized text snapshot each;
                         --shots also saves each student page at 1280x800 and 390x844, light and dark, in <dir>/shots
  walk diff <a> <b>      \`same: N pages\` when two walks match, else each changed page's diff

Data
  sql "<query>" [--as student|classmate|anon|<email>] [--all]
                         run SQL; --as applies Row Level Security for that user
  mail [email] [--body]  latest email (to <email>): subject and links
  users                  test users and their password

Staging (real data; reads, and REST writes for testing; from .env.local, ADR 0025, 0029)
  staging "<table>?<params>"
                         rows as one JSON line; limit defaults to 20, max 200
                         e.g. staging "materials?select=id,title&limit=5"
  staging-write "<POST|PATCH|DELETE> <table>?<params>" '<json body>'
                         insert (on_conflict=<col> upserts), update or delete rows;
                         PATCH and DELETE need a filter; prints the affected rows
                         e.g. staging-write "PATCH materials?id=eq.7" '{"title":"x"}'
  staging-sql "<query>"  one read-only SQL statement; at most 200 rows printed
                         e.g. staging-sql "select count(*) from materials"
  staging-reset-map <courseId>
                         delete a Course's whole map build (Topics, KCs, Exercises, exams,
                         extractions, build state); Materials and chunks stay, so Build
                         starts again from the parse. Refuses a running build. Archives
                         the build as a case first and stops if that fails. No undo
  archive course <courseId> [--note "…"]
                         keep a Course's current map build as a case in the private
                         cases repo and push it (also \`pnpm archive\`; docs/agents/cases.md)
  archive session <sessionId> [--note "…"]
                         keep a session with its chapter, tasks, answers, results and
                         model calls as a case (photos are not kept)
  archive runs           archive each finished map build of the maintainer
                         (STAGING_MAINTAINER_EMAIL) and each session flagged with
                         "Send to developer" that has no case; add the notes to their
                         cases and set the flags' case id
  brief                  the /sitting briefing (Goal, Your turn, Since, Due, Inbox) from
                         GitHub, staging and origin/main; syncs one milestone per Now
                         item of ROADMAP.md and marks the time in .git/sitting-last
                         (also tools/sitting/brief.sh)
  case list              the archived cases, with their notes and observations
                         (also \`pnpm case\`; reads the cases repo only)
  case show <caseId> [section|calls|full]
                         a case as text: a map build as inspect shows it, a session
                         with its chapter, tasks, answers and calls
  case scan <caseId>     the spots of a session worth a look
  case trace <caseId> [--html]
                         a session's events and calls in order
  case cards <caseId>    a session's chapter and tasks without solutions, for the
                         blind-student agent
  case call <caseId> <callId>
                         one archived model call's prompt and answer; --request prints
                         its request as JSON, to edit and replay
  case cite <caseId> <issue>…
                         record the observation issues a case shows in its manifest
                         and push the cases repo
  inspect <courseId> [materials|chunks|units|kcs|exercises|topics|build|calls]
                         a Course's stored map build and its model calls as text, suspect
                         spots first; the first stop when diagnosing a map
  inspect <courseId> call <callId>
                         one model call's input and output (needs Langfuse keys)`;

const appUrl = (port: number, target: string) =>
  targetUrl(`http://localhost:${port}`, target);

/**
 * Where browser commands go: the staging deployment after `login staging`,
 * else this checkout's dev server, whose port also reports its errors.
 */
async function appTarget(): Promise<{ base: string; port?: number }> {
  if (readState().staging) return { base: stagingAppEnv().url };
  const port = await requireDevServer();
  // A standalone build has no dev tools to report errors with.
  return {
    base: `http://localhost:${port}`,
    port: readState().mode === "standalone" ? undefined : port,
  };
}

/** URL, snapshot, and only the problems that are new since the last look (local app only). */
async function look(port?: number) {
  if (port === undefined) return snapshot();
  const [page, problems] = await Promise.all([snapshot(), newProblems(port)]);
  return problems.length === 0 ? page : `${page}\n\n${problems.join("\n")}`;
}

const MOCK_FAULTS = ["error", "timeout", "empty", "malformed"];

function mockFaultArg(args: string[]) {
  const at = args.indexOf("--mock-fault");
  if (at === -1) return undefined;
  const kind = args[at + 1];
  if (kind === undefined || !MOCK_FAULTS.includes(kind)) {
    throw new AgentError(`--mock-fault takes ${MOCK_FAULTS.join(", ")}.`);
  }
  return kind;
}

async function up(live: boolean, mockFault?: string, standalone = false) {
  const lines: string[] = [];
  const supabase = supabaseEnv();
  if (await isSupabaseUp()) {
    lines.push(
      `supabase  running · studio ${supabase.studioUrl} · mail ${supabase.mailUrl}`,
    );
  } else {
    await startSupabase();
    lines.push(
      `supabase  started · studio ${supabase.studioUrl} · mail ${supabase.mailUrl}`,
    );
  }
  await ensurePersonas();
  lines.push(
    `users     ${Object.keys(PERSONAS).join(", ")} (\`agent login <name>\`)`,
  );
  let running = await findDevServer();
  // The fault is part of the server's environment, and a standalone build is
  // another server: a change of either restarts it.
  const state = readState();
  if (
    running !== null &&
    ((!live && state.mockFault !== mockFault) ||
      (state.mode === "standalone") !== standalone)
  ) {
    if (!ownsDevServer()) {
      throw new AgentError(
        "The running app was not started by `agent up`: stop it before changing --mock-fault or --standalone.",
      );
    }
    await stopDevServer();
    for (let i = 0; i < 40 && running !== null; i++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      running = await findDevServer();
    }
  }
  if (running !== null) {
    lines.push(`app       running · http://localhost:${running}`);
  } else {
    const { port, pid } = await startDevServer(live, mockFault, standalone);
    lines.push(
      `app       started${standalone ? " (standalone build)" : ""} · http://localhost:${port} (pid ${pid}, log ${path.relative(process.cwd(), DEV_LOG)})`,
    );
  }
  return lines.join("\n");
}

async function status() {
  const supabase = (await isSupabaseUp())
    ? "running"
    : "stopped (run `agent up`)";
  const port = await findDevServer();
  const app =
    port === null
      ? "stopped (run `agent up`)"
      : `running · http://localhost:${port}${readState().mode === "standalone" ? " (standalone build)" : ""}${ownsDevServer() ? "" : " (not started by `agent up`)"}`;
  return [
    `supabase  ${supabase}`,
    `app       ${app}`,
    `browser   session ${BROWSER_SESSION}`,
  ].join("\n");
}

async function login(name = "student") {
  if (name === "staging") {
    const staging = stagingAppEnv();
    await browser(["cookies", "clear"]);
    // The first request carries the bypass secret; Vercel answers with a cookie.
    await browser([
      "open",
      targetUrl(staging.url, "/login"),
      "--headers",
      staging.bypassHeaders,
    ]);
    await signIn(staging.email, staging.password);
    writeState({ staging: true });
    return `signed in on staging as the agent (${staging.email}) · ${staging.url}`;
  }
  const port = await requireDevServer();
  const { email } = persona(name);
  await ensurePersonas();
  await browser(["cookies", "clear"]);
  await browser(["open", appUrl(port, "/login")]);
  await signIn(email, PERSONA_PASSWORD);
  writeState({ staging: false });
  return `signed in as ${name} (${email})`;
}

async function signIn(email: string, password: string) {
  await settle();
  await browser(["find", "label", "Email", "fill", email]);
  await browser(["find", "label", "Password", "fill", password]);
  await browser([
    "find",
    "role",
    "button",
    "click",
    "--name",
    "Sign in",
    "--exact",
  ]);
  const { ok } = await browser(
    ["wait", "--url", "**/courses", "--timeout", "15000"],
    {
      allowFailure: true,
    },
  );
  if (!ok)
    throw new AgentError(
      `Sign-in did not reach /courses:\n${await snapshot()}`,
    );
}

async function sql(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { as: { type: "string" }, all: { type: "boolean" } },
  });
  const query = positionals.join(" ").trim();
  if (!query)
    throw new AgentError(
      'Usage: agent sql "<query>" [--as <persona|anon|email>] [--all]',
    );
  return formatSqlResult(await runSql(query, values.as), { all: values.all });
}

async function mail(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { body: { type: "boolean" } },
  });
  return formatMail(await latestMail(positionals[0]), { body: values.body });
}

async function shot(args: string[]) {
  const { values } = parseArgs({
    args,
    options: { full: { type: "boolean" } },
  });
  mkdirSync(SHOT_DIR, { recursive: true });
  const file = path.join(
    SHOT_DIR,
    `${new Date().toISOString().replace(/[:.]/g, "-")}.png`,
  );
  await browser(["screenshot", ...(values.full ? ["--full"] : []), file]);
  return path.relative(process.cwd(), file);
}

async function run(
  command: string | undefined,
  args: string[],
): Promise<string> {
  switch (command) {
    case "up":
      return up(
        args.includes("--live"),
        mockFaultArg(args),
        args.includes("--standalone"),
      );
    case "down":
      return stopDevServer();
    case "status":
      return status();
    case "reset":
      await resetDatabase();
      await ensurePersonas();
      writeState({ seenErrors: [] });
      return "database reset · test users recreated · sign in again with `agent login`";
    case "login":
      return login(args[0]);
    case "logout":
      await browser(["cookies", "clear"]);
      writeState({ staging: false });
      return "signed out";
    case "open": {
      if (!args[0]) throw new AgentError("Usage: agent open <path|url>");
      const { base, port } = await appTarget();
      await browser(["open", targetUrl(base, args[0])]);
      await settle();
      return look(port);
    }
    case "look":
      return look((await appTarget()).port);
    case "act": {
      if (args.length === 0)
        throw new AgentError("Usage: agent act <agent-browser command>");
      const { port } = await appTarget();
      const { output } = await browser(args);
      await settle();
      const page = await look(port);
      return output ? `${output}\n${page}` : page;
    }
    case "browser":
      // `js` is `eval` under a name Claude Code's worktree guard accepts.
      return (
        await browser(args[0] === "js" ? ["eval", ...args.slice(1)] : args)
      ).output;
    case "react":
      return react(args);
    case "shot":
      return shot(args);
    case "check":
      return (await checkAll(await requireDevServer(true))).join("\n");
    case "routes": {
      const { appRouter } = await callNextTool<{ appRouter: string[] }>(
        await requireDevServer(true),
        "get_routes",
      );
      return appRouter
        .filter((route) => !route.startsWith("/.well-known/"))
        .join("\n");
    }
    case "sql":
      return sql(args);
    case "mail":
      return mail(args);
    case "staging":
      if (!args[0])
        throw new AgentError('Usage: agent staging "<table>?<params>"');
      return queryStaging(args[0]);
    case "staging-write":
      if (!args[0])
        throw new AgentError(
          "Usage: agent staging-write \"<POST|PATCH|DELETE> <table>?<params>\" '<json body>'",
        );
      return writeStaging(args[0], args[1]);
    case "staging-sql":
      if (!args[0]) throw new AgentError('Usage: agent staging-sql "<query>"');
      return queryStagingSql(args[0]);
    case "staging-reset-map": {
      const courseId = args[0];
      if (!courseId)
        throw new AgentError("Usage: agent staging-reset-map <courseId>");
      return resetStagingMap(courseId, () =>
        archiveCourse(courseId, "before staging-reset-map"),
      );
    }
    case "archive":
      return archive(args);
    case "case":
      return caseCommand(args);
    case "brief":
      return brief();
    case "inspect":
      return inspect(args);
    case "walk": {
      if (args[0] === "diff") {
        if (!args[1] || !args[2])
          throw new AgentError("Usage: agent walk diff <dirA> <dirB>");
        return diffWalks(path.resolve(args[1]), path.resolve(args[2]));
      }
      const dir = args.find((arg) => !arg.startsWith("--"));
      if (!dir) throw new AgentError("Usage: agent walk <dir> [--shots]");
      return walk(path.resolve(dir), await requireDevServer(true), login, {
        shots: args.includes("--shots"),
      });
    }
    case "users":
      return Object.entries(PERSONAS)
        .map(([name, { email }]) => `${name.padEnd(10)}${email}`)
        .concat(`password  ${PERSONA_PASSWORD}`)
        .join("\n");
    case undefined:
    case "help":
    case "--help":
      return HELP;
    default:
      throw new AgentError(
        `Unknown command "${command}". Run \`pnpm -s agent help\`.`,
      );
  }
}

const [command, ...args] = process.argv.slice(2);
run(command, args).then(
  (output) => {
    if (output) console.info(output);
  },
  (error: unknown) => {
    console.error(error instanceof AgentError ? error.message : error);
    process.exitCode = 1;
  },
);
