// @vitest-environment node
import { describe, expect, test, vi } from "vitest";
import { runPython } from "./run-python";

vi.mock("server-only", () => ({}));

const LIMIT = 60_000;

vi.stubEnv("SECRET_OF_THE_SERVER", "s3cret");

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
});
