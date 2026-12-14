import "server-only";
import { spawn } from "node:child_process";

/**
 * The math runner (#183): evaluates a mathjs program, one assignment per
 * line with units inline, in its own process under a time limit, and returns
 * every assigned variable's value. `compute` and the generated Problems'
 * programs run through `MathRunner`, so a sandbox can replace the process
 * later. The failure rules are in `docs/agents/notes/mathjs-programs.md`.
 */

export const MAX_PROGRAM_LENGTH = 4_000;

/** How long a program may run once mathjs has loaded in its worker. */
const RUN_TIME_LIMIT_MS = 2_000;

/** How long a process may take to load mathjs before the run fails. */
const START_LIMIT_MS = 20_000;

/** The runner process's heap, beyond which it dies and the run fails. */
const MAX_HEAP_MB = 256;

/** How much of the runner process's stderr a start failure logs. */
const MAX_STDERR_LENGTH = 4_000;

type DeclaredAnswer = {
  variable: string;
  /** A mathjs unit such as "kN" or "m/s^2"; null for a plain number. */
  unit: string | null;
};

type ProgramValue = {
  /** The number in `unit`; null for a value that is no number or quantity. */
  value: number | null;
  /** Its unit; null for a plain number. */
  unit: string | null;
  /** The value as mathjs prints it, such as "22.5 kN" or "[1, 2]". */
  text: string;
};

/**
 * A declared final answer's value: a number in its declared unit, or a
 * vector, matrix or complex number (`value` null) declared without one.
 */
type AnswerValue = DeclaredAnswer & {
  /** The number in `unit`; null for a vector, matrix or complex number. */
  value: number | null;
  /** The value as a mathjs expression, in `unit`: its answer key. */
  text: string;
};

type ProgramRun =
  | {
      ok: true;
      /** Every assigned variable but functions, by name. */
      values: Record<string, ProgramValue>;
      /** The declared final answers, in the order given. */
      answers: AnswerValue[];
    }
  | { ok: false; error: string };

export type MathRunner = {
  run: (program: string, answers?: DeclaredAnswer[]) => Promise<ProgramRun>;
};

/**
 * The runner process's source, an ES module passed to
 * `node --input-type=module -e`. It imports mathjs as ESM: a `require` needs
 * mathjs's CommonJS files, which a deployed function lacks. It sends `ready` once mathjs
 * has loaded, takes one program, and sends the run's result. Every failure
 * rule but the length and time limits is here.
 */
const RUNNER_SOURCE = String.raw`
import * as mathjs from "mathjs";
// Its own instance, so the units and functions added below stay here.
const math = mathjs.create(mathjs.all);
// Torque units, which mathjs lacks: Nm, kNm.
math.createUnit("Nm", { definition: "1 N*m", prefixes: "short" });
// atan2 takes two quantities of the same kind, such as 3 m and 400 cm.
const atan2 = math.atan2;
math.import({
  atan2: (y, x) => {
    if (!math.isUnit(y) || !math.isUnit(x)) return atan2(y, x);
    if (!y.equalBase(x)) throw new Error("atan2 needs two quantities of the same kind");
    const unit = y.formatUnits();
    return atan2(y.toNumber(unit), x.toNumber(unit));
  },
}, { override: true });
process.send({ type: "ready" });
const done = (result) => process.send({ type: "done", result });
const fail = (error) => done({ ok: false, error });
const text = (value) => math.format(value, { precision: 14 });
const list = (names) => names.join(", ");

// Whether a value holds only finite numbers, inside a matrix or a complex
// number too.
function finite(value) {
  if (typeof value === "number") return Number.isFinite(value);
  if (math.isUnit(value)) return value.value === null || finite(value.toNumber());
  if (math.isComplex(value)) return Number.isFinite(value.re) && Number.isFinite(value.im);
  if (math.isBigNumber(value)) return value.isFinite();
  if (math.isMatrix(value)) return finite(value.valueOf());
  if (Array.isArray(value)) return value.every(finite);
  return true;
}

function run({ program, answers }) {
  const node = math.parse(program);
  // Only the program's own lines assign variables; a function's parameters
  // are local to it, so f(m) = m^2 shadows nothing.
  const lines = node.type === "BlockNode" ? node.blocks.map((b) => b.node) : [node];
  const assigned = new Set();
  for (const n of lines) {
    if (n.type !== "AssignmentNode" && n.type !== "FunctionAssignmentNode") continue;
    if (typeof n.name === "string" && math.Unit.isValuelessUnit(n.name)) assigned.add(n.name);
  }
  // An assigned name wins over the unit, which is fine until the program
  // also writes it as a unit, as in 300 m/s: mathjs then multiplies by the
  // variable and computes a wrong value without a word.
  const shadowing = new Set();
  const named = (n) => n.type === "SymbolNode" ? n.name : n.type === "OperatorNode" && n.op === "^" ? named(n.args[0]) : null;
  // mathjs reads a bare symbol as a unit after an implicit multiplication
  // (300 m), as the divisor of one (300 m/s) and as the target of to(x, N).
  const mark = (n) => {
    const name = named(n);
    if (name !== null && assigned.has(name)) shadowing.add(name);
  };
  node.traverse((n) => {
    if (n.type === "OperatorNode" && n.implicit) n.args.slice(1).forEach(mark);
    else if (n.type === "OperatorNode" && n.op === "/" && n.args[0].type === "OperatorNode" && n.args[0].implicit) mark(n.args[1]);
    else if (n.type === "OperatorNode" && n.op === "to") mark(n.args[1]);
    else if (n.type === "FunctionNode" && (n.fn.name === "to" || n.fn.name === "toNumber")) n.args.slice(1).forEach(mark);
  });
  if (shadowing.size > 0) {
    return fail("These variable names are mathjs units, which they would shadow: " + list([...shadowing]) + ". Rename them, such as mass_flow for m, and run the program again.");
  }
  const scope = new Map();
  node.compile().evaluate(scope);
  const values = {};
  const infinite = [];
  for (const [name, value] of scope) {
    if (typeof value === "function") continue;
    if (typeof value === "number") {
      values[name] = { value, unit: null, text: text(value) };
    } else if (math.isUnit(value)) {
      const number = value.value === null ? null : value.toNumber();
      values[name] = { value: number, unit: value.formatUnits() || null, text: text(value) };
    } else {
      values[name] = { value: null, unit: null, text: text(value) };
    }
    if (!finite(value)) infinite.push(name);
  }
  if (infinite.length > 0) {
    return fail("These variables are not finite: " + list(infinite.map((n) => n + " = " + values[n].text)) + ". Check for a division by zero or an overflow.");
  }
  const results = [];
  for (const { variable, unit } of answers) {
    const value = scope.get(variable);
    if (value === undefined || typeof value === "function") {
      return fail("The final answer " + variable + " is not assigned in the program.");
    }
    const shown = variable + " = " + text(value);
    if (unit === null) {
      if (typeof value === "number") {
        results.push({ variable, unit, value, text: text(value) });
        continue;
      }
      if (!math.isMatrix(value) && !Array.isArray(value) && !math.isComplex(value)) {
        return fail(shown + " is declared without a unit, so it must be a number, a vector, a matrix or a complex number.");
      }
      if (math.isMatrix(value) || Array.isArray(value)) {
        const elements = math.flatten(math.isMatrix(value) ? value.valueOf() : value);
        if (!elements.every((e) => typeof e === "number" || math.isComplex(e))) {
          return fail(shown + " is declared without a unit, so its elements must be plain or complex numbers.");
        }
      }
      results.push({ variable, unit, value: null, text: text(value) });
      continue;
    }
    let target;
    try {
      target = math.unit(unit);
    } catch {
      return fail("The final answer " + variable + " is declared in " + unit + ", which is no mathjs unit.");
    }
    if (typeof value === "number") {
      results.push({ variable, unit, value, text: text(value) + " " + unit });
      continue;
    }
    if (!math.isUnit(value) || value.value === null || !value.equalBase(target)) {
      return fail(shown + " is no quantity in " + unit + ": it must carry a unit convertible to " + unit + ". Dividing by a unit, as in x / 1000 N, drops it.");
    }
    const number = value.toNumber(unit);
    results.push({ variable, unit, value: number, text: text(number) + " " + unit });
  }
  done({ ok: true, values, answers: results });
}

process.once("message", (input) => {
  try {
    run(input);
  } catch (error) {
    fail("The program failed: " + (error instanceof Error ? error.message : String(error)));
  }
});
`;

const failed = (error: string): ProgramRun => ({ ok: false, error });

type RunnerMessage = { type: "ready" } | { type: "done"; result: ProgramRun };

/**
 * Runs a program in a new Node process, killed after the time limit. A
 * process, not a worker thread: a worker's heap limits don't stop a large
 * allocation such as `range(1, 1e8)`, whose out-of-memory error aborts the
 * whole server, while a process only takes itself down.
 */
function runInProcess(
  program: string,
  answers: DeclaredAnswer[] = [],
): Promise<ProgramRun> {
  if (program.length > MAX_PROGRAM_LENGTH) {
    return Promise.resolve(
      failed(
        `The program has ${program.length} characters, more than the ${MAX_PROGRAM_LENGTH} allowed.`,
      ),
    );
  }
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [
        `--max-old-space-size=${MAX_HEAP_MB}`,
        "--input-type=module",
        "-e",
        RUNNER_SOURCE,
      ],
      // No environment, so a program can never reach the server's secrets.
      {
        env: { NODE_ENV: "production" },
        // stderr is collected, so a start failure logs its cause: Vercel's
        // logs miss what a child writes to an inherited stderr.
        stdio: ["ignore", "ignore", "pipe", "ipc"],
      },
    );
    let settled = false;
    let ready = false;
    let stderr = "";
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string) => {
      if (stderr.length < MAX_STDERR_LENGTH) stderr += chunk;
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (run: ProgramRun) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill("SIGKILL");
      resolve(run);
    };
    timer = setTimeout(
      () => finish(failed("The math runner did not start.")),
      START_LIMIT_MS,
    );
    child.on("message", (message: RunnerMessage) => {
      if (message.type === "done") return finish(message.result);
      ready = true;
      clearTimeout(timer);
      timer = setTimeout(
        () =>
          finish(
            failed(
              `The program ran longer than ${RUN_TIME_LIMIT_MS / 1000} s and was stopped.`,
            ),
          ),
        RUN_TIME_LIMIT_MS,
      );
      child.send({ program, answers });
    });
    child.on("error", (error) =>
      finish(failed(`The math runner failed: ${error.message}`)),
    );
    // "close", not "exit": it fires once stderr has been read to the end.
    child.on("close", () => {
      if (ready) {
        return finish(
          failed(
            "The program stopped without a result: it may have run out of memory.",
          ),
        );
      }
      if (!settled) {
        console.error("The math runner could not start:", stderr.trim());
      }
      finish(failed("The math runner could not start."));
    });
  });
}

export const mathRunner: MathRunner = {
  run: runInProcess,
};
