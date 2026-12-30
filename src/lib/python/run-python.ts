import "server-only";
import { spawn } from "node:child_process";
import { realpathSync } from "node:fs";
import path from "node:path";

/**
 * Runs Python that a model wrote: Pyodide (CPython as WebAssembly, with numpy
 * and sympy) in a process of its own (ADR 0036). What the code is made of
 * comes from uploaded files, so it counts as hostile. The process gets an empty
 * environment, reads nothing but Pyodide's own files, opens no connection,
 * starts no other process and cannot make JavaScript out of text.
 */

export type PythonResult = { ok: boolean; text: string };

/** How long the code may run once Python is loaded. */
const RUN_LIMIT_MS = 20_000;
/** Loading takes one second here, and longer on a function that just started. */
const START_LIMIT_MS = 30_000;
/** The most that one run can take in all. */
export const PYTHON_LIMIT_MS = START_LIMIT_MS + RUN_LIMIT_MS;
/** 512 MB in the 64 KB pages of WebAssembly. */
const MEMORY_PAGES = 8192;
const MAX_OUTPUT_CHARS = 4_000;
const MAX_CODE_CHARS = 20_000;

const PYODIDE_DIR = path.join(process.cwd(), "node_modules/pyodide");

/** The process's program. Its first line of output says that Python is ready. */
const RUNNER = String.raw`
import dgram from "node:dgram";
import dns from "node:dns";
import { constants } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import net from "node:net";
import { pathToFileURL } from "node:url";

// Python can reach Pyodide's own JavaScript, and with it whatever that can
// load. Node 24 has no permission for the network, so every way to it is
// replaced before Pyodide starts, and nothing keeps the original.
const refuse = () => {
  throw new Error("There is no network here.");
};
const close = (object, names) => {
  for (const name of names) {
    Object.defineProperty(object, name, { value: refuse, writable: false, configurable: false });
  }
};
// fetch, http and tls all connect through net.Socket.
close(net.Socket.prototype, ["connect"]);
close(net.Server.prototype, ["listen"]);
close(dgram.Socket.prototype, ["bind", "connect", "send"]);
const lookups = (object) =>
  Object.keys(object).filter((name) => /^(lookup|resolve|reverse)/.test(name));
close(dns, lookups(dns));
close(dns.promises, lookups(dns.promises));
for (const { prototype } of [dns.Resolver, dns.promises.Resolver]) {
  for (let each = prototype; each && each !== Object.prototype; each = Object.getPrototypeOf(each)) {
    close(each, Object.getOwnPropertyNames(each).filter((name) => /^(resolve|reverse)/.test(name)));
  }
}
close(globalThis, ["fetch", "WebSocket", "EventSource"]);
syncBuiltinESMExports();

// Pyodide asks for these numbers in a way Node's permissions refuse.
process.binding = () => ({ fs: constants });
const dir = process.argv[1];
const { loadPyodide } = await import(pathToFileURL(dir + "/pyodide.mjs"));
let code = "";
for await (const chunk of process.stdin) code += chunk;
const python = await loadPyodide({
  indexURL: dir + "/",
  jsglobals: Object.create(null),
  stderr() {},
});
await python.loadPackagesFromImports(code, { messageCallback() {}, errorCallback() {} });
await python.runPythonAsync(${"`"}
from pyodide.code import eval_code_async
async def _run(code):
    try:
        await eval_code_async(code, {"__name__": "__main__"})
    except SystemExit as end:
        if isinstance(end.code, str):
            print(end.code)
        return end.code in (None, 0)
    return True
${"`"});
process.stdout.write("ready\n");
try {
  if (!(await python.globals.get("_run")(code))) process.exitCode = 3;
} catch (error) {
  process.stdout.write("\n" + String(error.message ?? error).trim().split("\n").slice(-3).join("\n"));
  process.exitCode = 3;
}
`;

export async function runPython(code: string): Promise<PythonResult> {
  if (code.length > MAX_CODE_CHARS) {
    return { ok: false, text: "Not run: the code is too long." };
  }
  let dir: string;
  try {
    dir = realpathSync(PYODIDE_DIR);
  } catch (error) {
    // Such as a deployed function without these files.
    return unavailable(String(error));
  }
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [
        "--permission",
        `--allow-fs-read=${dir}`,
        "--disallow-code-generation-from-strings",
        `--wasm-max-mem-pages=${MEMORY_PAGES}`,
        "--no-warnings",
        "--input-type=module",
        "--eval",
        RUNNER,
        dir,
      ],
      {
        env: {} as NodeJS.ProcessEnv,
        cwd: dir,
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
    let output = "";
    let errors = "";
    let ready = false;
    let settled = false;
    let timer = setTimeout(() => finish(unavailable("start")), START_LIMIT_MS);
    const finish = (result: PythonResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill("SIGKILL");
      resolve(result);
    };
    child.stdout.setEncoding("utf8").on("data", (data: string) => {
      output += data;
      if (!ready && output.startsWith("ready\n")) {
        ready = true;
        output = output.slice("ready\n".length);
        clearTimeout(timer);
        timer = setTimeout(
          () =>
            finish({
              ok: false,
              text: `Stopped after ${RUN_LIMIT_MS / 1000} seconds.`,
            }),
          RUN_LIMIT_MS,
        );
      }
      // Code that prints without end stops here.
      if (output.length > 10 * MAX_OUTPUT_CHARS) finish(printed(output, true));
    });
    child.stderr.setEncoding("utf8").on("data", (data: string) => {
      if (errors.length < MAX_OUTPUT_CHARS) errors += data;
    });
    child.on("error", (error) => finish(unavailable(String(error))));
    child.on("close", (exitCode) => {
      if (!ready) return finish(unavailable(errors || `exit ${exitCode}`));
      if (exitCode === 0) return finish(printed(output, true));
      if (exitCode === 3) return finish(printed(output, false));
      finish({
        ok: false,
        text: "Stopped: Python broke down, most likely because it needed too much memory.",
      });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(code);
  });
}

const printed = (output: string, ok: boolean): PythonResult => ({
  ok,
  text:
    output.trim().slice(0, MAX_OUTPUT_CHARS) ||
    "No output. Use print() to see results.",
});

/** Python itself did not start. The model goes on without it. */
function unavailable(reason: string): PythonResult {
  console.error("Python did not start:", reason);
  return {
    ok: false,
    text: "Python isn't available now. Calculate by hand, step by step.",
  };
}
