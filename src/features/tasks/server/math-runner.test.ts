// @vitest-environment node
import * as childProcess from "node:child_process";
import { describe, expect, test, vi } from "vitest";
import {
  MAX_PROGRAM_LENGTH,
  mathRunner,
} from "@/features/tasks/server/math-runner";

vi.mock("server-only", () => ({}));
vi.mock("node:child_process", { spy: true });

const run = mathRunner.run;

const thrust = `mass_flow = 40 kg/s
v_exit = 600 m/s
v_flight = 250 m/s
thrust = mass_flow * (v_exit - v_flight)
thrust_kN = to(thrust, kN)`;

describe("mathRunner", () => {
  test("returns every assigned variable and the declared answers", async () => {
    const result = await run(thrust, [{ variable: "thrust", unit: "kN" }]);
    expect(result).toMatchObject({
      ok: true,
      values: {
        mass_flow: { value: 40, unit: "kg / s" },
        thrust_kN: { value: 14, unit: "kN", text: "14 kN" },
      },
      answers: [{ variable: "thrust", unit: "kN", value: 14, text: "14 kN" }],
    });
  });

  test("returns a vector, matrix or complex answer declared plain as its text", async () => {
    const result = await run("M = [[1, 2], [0, 1]]\nv = [2, -3]\nz = 3 + 4i", [
      { variable: "M", unit: null },
      { variable: "v", unit: null },
      { variable: "z", unit: null },
    ]);
    expect(result).toMatchObject({
      ok: true,
      answers: [
        { variable: "M", value: null, text: "[[1, 2], [0, 1]]" },
        { variable: "v", value: null, text: "[2, -3]" },
        { variable: "z", value: null, text: "3 + 4i" },
      ],
    });
    expect((await run('s = "text"', [{ variable: "s", unit: null }])).ok).toBe(
      false,
    );
  });

  test("fails a program that throws", async () => {
    await expect(run("a = 2 +")).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining("The program failed"),
    });
  });

  test("fails a program over the time limit", async () => {
    await expect(
      run("total = sum(map(range(1, 3e6), f(x) = sum(range(1, 20))))"),
    ).resolves.toEqual({
      ok: false,
      error: "The program ran longer than 2 s and was stopped.",
    });
  });

  // Whether the heap or the time limit stops it first depends on the machine.
  test("fails a program that runs out of memory, and only it", async () => {
    await expect(run("total = sum(range(1, 3e7))")).resolves.toMatchObject({
      ok: false,
      error: expect.stringMatching(/out of memory|ran longer than 2 s/),
    });
    expect((await run(thrust)).ok).toBe(true);
  });

  test("says so when the process fails before it is ready", async () => {
    const real = childProcess.spawn;
    vi.mocked(childProcess.spawn).mockImplementationOnce(((
      command: string,
      args: string[],
      options: childProcess.SpawnOptions,
    ) =>
      real(
        command,
        [...args.slice(0, -1), 'throw new Error("no mathjs");'],
        options,
      )) as typeof childProcess.spawn);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(run("x = 1")).resolves.toEqual({
      ok: false,
      error: "The math runner could not start.",
    });
    expect(log).toHaveBeenCalledWith(
      "The math runner could not start:",
      expect.stringContaining("no mathjs"),
    );
    log.mockRestore();
  });

  test("fails a program over the length cap", async () => {
    const result = await run(`x = ${"1+".repeat(MAX_PROGRAM_LENGTH)}1`);
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("more than the 4000 allowed"),
    });
  });

  // The note's first case: `m` shadows the metre.
  test("fails a program that assigns to a unit name", async () => {
    const result = await run("m = 2.5 kg/s\nv = 300 m/s\nF = m * v");
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining(
        "mathjs units, which they would shadow: m",
      ),
    });
  });

  test("fails a variable named like a unit used as a divisor or a to() target", async () => {
    for (const source of [
      "s = 5 m\nv = 300 m/s",
      "N = 3\nF = 5 kN\nx = to(F, N)",
    ]) {
      expect(await run(source)).toMatchObject({
        ok: false,
        error: expect.stringContaining("would shadow"),
      });
    }
  });

  test("passes a function whose parameter is named like a unit", async () => {
    const result = await run("f(m) = m^2\nsquare = f(3)");
    expect(result).toMatchObject({
      ok: true,
      values: { square: { value: 9 } },
    });
  });

  test("fails a final answer in the wrong kind of unit", async () => {
    const result = await run("speed = 3 m/s", [
      { variable: "speed", unit: "kN" },
    ]);
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("is no quantity in kN"),
    });
  });

  test("fails a final answer in another dimension, or with a unit declared plain", async () => {
    const source = "speed = 3 m/s";
    for (const unit of ["kN", null, "parsecs_per_fortnight"]) {
      const result = await run(source, [{ variable: "speed", unit }]);
      expect(result.ok, String(unit)).toBe(false);
    }
    expect((await run(source, [{ variable: "missing", unit: null }])).ok).toBe(
      false,
    );
  });

  test("fails a non-finite value", async () => {
    const result = await run("zero = 0\nratio = 1 / zero");
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("ratio = Infinity"),
    });
  });

  test("fails a non-finite value inside a matrix or a complex number", async () => {
    for (const program of [
      "x = [1, 1/0]",
      "x = [[1], [0/0]]",
      "x = 1/0 + 2i",
    ]) {
      const result = await run(program);
      expect(result, program).toMatchObject({
        ok: false,
        error: expect.stringContaining("not finite: x ="),
      });
    }
  });
});

describe("mathRunner units", () => {
  test("knows Nm and kNm", async () => {
    const result = await run("torque = 2.5 kNm\nlower = to(torque, Nm)", [
      { variable: "lower", unit: "Nm" },
    ]);
    expect(result).toMatchObject({
      ok: true,
      answers: [{ value: 2500, text: "2500 Nm" }],
    });
  });

  test("atan2 takes two quantities of the same kind", async () => {
    const result = await run("angle = atan2(3 m, 400 cm)\nplain = atan2(1, 1)");
    expect(result).toMatchObject({
      ok: true,
      values: {
        angle: { value: 0.6435011087932844 },
        plain: { value: 0.7853981633974483 },
      },
    });
    expect((await run("bad = atan2(3 m, 4 s)")).ok).toBe(false);
  });

  test("allows variables named like a unit unless the program also uses the name as a unit", async () => {
    const fine = await run("F = 5 N\nh = 2 m\nb = 3 m\nwork = F * h");
    expect(fine).toMatchObject({ ok: true, values: { work: { value: 10 } } });
    const plain = await run("m = 2\nx = m * 3");
    expect(plain.ok).toBe(true);
    expect((await run("m = 2\nv = 300 m/s")).ok).toBe(false);
    expect((await run("m = 2\narea = 3 m^2")).ok).toBe(false);
  });

  test("a plain number declared with a unit counts as that unit", async () => {
    const result = await run("angle = 30", [
      { variable: "angle", unit: "deg" },
    ]);
    expect(result).toMatchObject({
      ok: true,
      answers: [{ value: 30, text: "30 deg" }],
    });
  });
});
