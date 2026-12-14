import { spawn, spawnSync } from "node:child_process";
import { closeSync, cpSync, existsSync, mkdirSync, openSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import {
  AgentError,
  BIN,
  CACHE_DIR,
  DEFAULT_PORT,
  ROOT,
  readState,
  safePort,
  writeState,
} from "./config";
import { readFrom } from "./fs";
import { projectOnPort } from "./next-mcp";

export const DEV_LOG = path.join(CACHE_DIR, "next-dev.log");
const START_TIMEOUT_MS = 90_000;
const BUILD_TIMEOUT_MS = 10 * 60_000;
/** Where `next build` puts the standalone server (`NEXT_STANDALONE=1`, next.config.ts). */
const STANDALONE_BUILD = path.join(ROOT, ".next-standalone");
const STANDALONE_SERVER = path.join(STANDALONE_BUILD, "standalone");

/** Whether something on the port answers HTTP, whatever it says. */
async function answers(port: number) {
  try {
    await fetch(`http://localhost:${safePort(port)}/login`, {
      redirect: "manual",
      signal: AbortSignal.timeout(3000),
    });
    return true;
  } catch {
    return false;
  }
}

/** The port of this checkout's running dev server, or null. */
export async function findDevServer() {
  const { mode, port: standalonePort, pid } = readState();
  // A standalone server has no dev tools to ask who it is: trust the pid.
  if (mode === "standalone") {
    return pid !== undefined &&
      standalonePort !== undefined &&
      isRunning(pid) &&
      (await answers(standalonePort))
      ? standalonePort
      : null;
  }
  const candidates = [...new Set([readState().port, DEFAULT_PORT])];
  for (const port of candidates) {
    if (port === undefined) continue;
    const project = await projectOnPort(port);
    if (project?.projectPath === ROOT) return port;
  }
  return null;
}

/**
 * Like findDevServer, but fails with the fix when none is running. With
 * `devTools`, also when it is a standalone build, which has none (Next's
 * error and route reports).
 */
export async function requireDevServer(devTools = false) {
  const port = await findDevServer();
  if (port === null) {
    throw new AgentError(
      "No dev server for this checkout. Run `pnpm -s agent up`.",
    );
  }
  if (devTools && readState().mode === "standalone") {
    throw new AgentError(
      "The app is a standalone build, which has no dev tools. Run `pnpm -s agent up` for next dev.",
    );
  }
  return port;
}

function isPortFree(port: number) {
  return new Promise<boolean>((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" });
    socket.once("connect", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => resolve(true));
  });
}

async function freePort() {
  // Another checkout (a worktree) may already serve the default port.
  for (let port = DEFAULT_PORT; port < DEFAULT_PORT + 20; port++) {
    if (await isPortFree(port)) return port;
  }
  throw new AgentError(`No free port in ${DEFAULT_PORT}-${DEFAULT_PORT + 19}.`);
}

function isRunning(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * The dev server's environment: always the mock provider, even when
 * `.env.local` names a live one (Next never overrides a set variable), unless
 * `live` keeps the provider of the environment and `.env.local`.
 */
export function devServerEnv<T extends Record<string, string | undefined>>(
  env: T,
  live = false,
  mockFault?: string,
): T & { AI_PROVIDER?: string; MOCK_AI_FAULT?: string } {
  if (live) return env;
  return { ...env, AI_PROVIDER: "mock", MOCK_AI_FAULT: mockFault };
}

/**
 * Builds the app as a standalone server, as a deployment ships it, and puts
 * the static files beside it: a dependency that file tracing drops is then
 * missing here, as it is on Vercel.
 */
function buildStandalone(log: number) {
  const build = spawnSync(BIN("next"), ["build"], {
    cwd: ROOT,
    env: { ...process.env, NEXT_STANDALONE: "1" },
    stdio: ["ignore", log, log],
    timeout: BUILD_TIMEOUT_MS,
  });
  if (build.status !== 0) {
    const tail = readFrom(log).text.trim().split("\n").slice(-20).join("\n");
    throw new AgentError(`next build failed:\n${tail}`);
  }
  cpSync(
    path.join(STANDALONE_BUILD, "static"),
    path.join(STANDALONE_SERVER, ".next-standalone/static"),
    { recursive: true },
  );
  const publicDir = path.join(ROOT, "public");
  if (existsSync(publicDir)) {
    cpSync(publicDir, path.join(STANDALONE_SERVER, "public"), {
      recursive: true,
    });
  }
}

/**
 * Starts `next dev`, or with `standalone` a standalone build of the app, in
 * the background and waits until it answers.
 */
export async function startDevServer(
  live = false,
  mockFault?: string,
  standalone = false,
) {
  const port = await freePort();
  mkdirSync(CACHE_DIR, { recursive: true });
  // Read back through the same descriptor if the server fails to start.
  const log = openSync(DEV_LOG, "w+");
  if (standalone) {
    try {
      buildStandalone(log);
    } catch (error) {
      closeSync(log);
      throw error;
    }
  }
  const env = devServerEnv(process.env, live, mockFault);
  const child = standalone
    ? spawn(process.execPath, ["server.js"], {
        cwd: STANDALONE_SERVER,
        env: { ...env, PORT: String(port), HOSTNAME: "localhost" },
        detached: true,
        stdio: ["ignore", log, log],
      })
    : spawn(BIN("next"), ["dev", "--port", String(port)], {
        cwd: ROOT,
        env,
        detached: true,
        stdio: ["ignore", log, log],
      });
  child.unref();
  if (child.pid === undefined) throw new AgentError("Could not start the app.");
  writeState({
    port,
    pid: child.pid,
    logOffset: 0,
    seenErrors: [],
    mockFault,
    mode: standalone ? "standalone" : "dev",
  });

  try {
    const deadline = Date.now() + START_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const up = standalone
        ? await answers(port)
        : (await projectOnPort(port))?.projectPath === ROOT;
      if (up) return { port, pid: child.pid };
      if (!isRunning(child.pid)) break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    const tail = readFrom(log).text.trim().split("\n").slice(-20).join("\n");
    throw new AgentError(
      `${standalone ? "The standalone server" : "next dev"} did not start on port ${port}:\n${tail}`,
    );
  } finally {
    // The server writes through its own copy of the descriptor.
    closeSync(log);
  }
}

/** Stops the dev server that `agent up` started. */
export async function stopDevServer() {
  const { pid } = readState();
  const port = await findDevServer();
  // A pid kept from before a reboot or crash can now belong to an unrelated
  // process: signal it only while this checkout's server answers.
  if (pid === undefined || !isRunning(pid) || port === null) {
    writeState({ pid: undefined });
    return port === null
      ? "app       not running"
      : `app       running on port ${port}, but not started by \`agent up\`: stop it where it was started`;
  }
  // The server runs in its own process group; stop next and its workers.
  process.kill(-pid, "SIGTERM");
  // A standalone server waits for open connections before it exits, and a
  // new server on its port would then be answered by it.
  for (let i = 0; i < 20 && isRunning(pid); i++) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (isRunning(pid)) process.kill(-pid, "SIGKILL");
  writeState({ pid: undefined });
  return `app       stopped (pid ${pid})`;
}

export function ownsDevServer() {
  const { pid } = readState();
  return pid !== undefined && isRunning(pid);
}
