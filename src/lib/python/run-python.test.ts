// @vitest-environment node
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { runPython } from "./run-python";

vi.mock("server-only", () => ({}));

const LIMIT = 60_000;

vi.stubEnv("SECRET_OF_THE_SERVER", "s3cret");

/** What reached a server on this machine, which any network call could. */
const reached: string[] = [];
const server = createServer((request, response) => {
  reached.push(request.url ?? "");
  response.end("out");
});
server.on("connection", () => reached.push("a connection"));
let port = 0;
beforeAll(async () => {
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  port = (server.address() as AddressInfo).port;
});
afterAll(() => {
  server.close();
});

// At the same time, since each starts a Python of its own.
describe.concurrent("runPython", { timeout: LIMIT }, () => {
  test("calculates with sympy and numpy", async () => {
    const result = await runPython(
      `import numpy as np
from sympy import Symbol, integrate
x = Symbol("x")
print(integrate(3 * x**2, x), round(float(np.std([1, 2, 3, 4])), 3))`,
    );

    expect(result).toEqual({ ok: true, text: "x**3 1.118" });
  });

  test("gives back the error of code that fails", async () => {
    const result = await runPython("print(1)\nprint(1 / 0)");

    expect(result.ok).toBe(false);
    expect(result.text).toMatch(/^1\n[^]*ZeroDivisionError: division by zero$/);
  });

  test("says so when nothing was printed", async () => {
    expect((await runPython("1 + 1")).text).toMatch(/Use print\(\)/);
  });

  test.each([
    ["sys.exit()", true],
    ["sys.exit(0)", true],
    ["sys.exit(1)", false],
  ])("keeps what was printed before %s", async (end, ok) => {
    expect(await runPython(`import sys\nprint(5)\n${end}`)).toEqual({
      ok,
      text: "5",
    });
  });

  test("stops code that prints without end", async () => {
    const result = await runPython("while True: print('x' * 1000)");

    expect(result.text.length).toBeLessThanOrEqual(4_000);
  });

  test("refuses more memory than a function can spare", async () => {
    const result = await runPython(
      "a = []\nwhile True: a.append(bytearray(50_000_000))",
    );

    expect(result.ok).toBe(false);
    expect(result.text).toMatch(/memory/i);
  });

  // Each line is a way from Python to the machine it runs on.
  test.each([
    ["the environment", "import os; print(dict(os.environ))"],
    ["a file", "print(open('/etc/passwd').read())"],
    ["the server's process", "print(open('/proc/self/environ').read())"],
    [
      "JavaScript from text",
      "import pyodide_js; print('out', pyodide_js.FS.constructor.constructor('return process.pid')())",
    ],
    [
      "JavaScript through run_js",
      "from pyodide.code import run_js; print('out', run_js('process.pid'))",
    ],
    ["the global object", "import js; print('out', js.process.pid)"],
    [
      "the file system of the server",
      "import pyodide_js; pyodide_js.mountNodeFS('/host', '/etc'); print('out', open('/host/passwd').read())",
    ],
    [
      "the network",
      "import urllib.request; print('out', urllib.request.urlopen('http://example.com').status)",
    ],
  ])("keeps the code away from %s", async (_way, code) => {
    const { text } = await runPython(code);

    expect(text).not.toMatch(/^out/m);
    expect(text).not.toContain("root:");
    expect(text).not.toContain("s3cret");
  });

  // Pyodide's own JavaScript is within Python's reach, and it can load Node's.
  test.each([
    [
      "Pyodide's loader",
      "import pyodide_js\nb = await pyodide_js._api.loadBinaryFile('http://127.0.0.1:PORT/loader')\nprint(bytes(b.to_py()))",
    ],
    [
      "a package from an address",
      "import pyodide_js\nawait pyodide_js.loadPackage('http://127.0.0.1:PORT/x-1.0-py3-none-any.whl')",
    ],
    [
      "Pyodide's fetch",
      "from pyodide.http import pyfetch\nr = await pyfetch('http://127.0.0.1:PORT/pyfetch')\nprint(await r.text())",
    ],
    [
      "Node's sockets",
      `import pyodide_js, socket
await pyodide_js._api.initializeNodeSockFS()
s = socket.create_connection(('127.0.0.1', PORT), 3)
s.send(b'GET /socket HTTP/1.0\\r\\n\\r\\n')
print(s.recv(100))`,
    ],
  ])("reaches no network through %s", async (way, code) => {
    const { text } = await runPython(code.replaceAll("PORT", String(port)));

    expect(reached, way).toEqual([]);
    expect(text).not.toMatch(/^(b')?(out|HTTP)/m);
  });
});

test("goes on without Python when its files are missing", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(process, "cwd").mockReturnValue("/nowhere");
  vi.resetModules();
  const { runPython: withoutFiles } = await import("./run-python");
  vi.restoreAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});

  expect((await withoutFiles("print(1)")).text).toMatch(/by hand/);
});
