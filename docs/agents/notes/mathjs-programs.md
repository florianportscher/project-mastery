# mathjs as the math runner

Verified on 2026-10-25 with the installed `mathjs` (15.x) under Node, for M5b (#183).

- `math.evaluate(program, scope)` takes a multi-line program, one assignment per line, and leaves every assigned variable in `scope` (a `Map` works). Units work inline: `mass_air_flow = 40 kg/s`.
- **A variable named like a unit shadows it** (see 2026-12-14 below for what the runner now allows). After `m = 2.5 kg/s`, the line `v = 300 m/s` reads `m` as the variable, not the metre, and `to(F, kN)` then throws `Units do not match ('kN' != '1875 kg^2 / s^3')`. The runner refuses a program that assigns a unit name and also writes it as a unit.
- **Dividing by a unit drops it.** MiMo wrote `thrust_kn = thrust_newton / 1000 N`, which is the bare number `22`, while declaring the unit `kN`. A final answer declared with a unit must evaluate to a unit quantity convertible to it.
- `import(...)` is undefined in the expression language, and the parser has no access to JavaScript.
- A self-recursive function (`f(x) = f(x) + 1`) throws `RangeError` after about 25 ms. `zeros(3000,3000)` takes about 40 ms, and `sum(map(range(1,1e6), f(x)=x^2))` about 160 ms, so a larger range can stall the thread: run programs under a time limit.
- `derivative('x^2*sin(x)', 'x')` works; there is no equation solver.
- **A worker thread's `resourceLimits` don't contain a large allocation.** `sum(range(1, 1e8))` in a worker with `maxOldGenerationSizeMb: 256` hits V8's fatal out-of-memory and aborts the whole Node process (Node 24). The runner therefore evaluates each program in its own `node --input-type=module -e` process (mathjs imported as ESM: a deployed function ships only the ESM files) with `--max-old-space-size`, which only takes itself down; spawning it and loading mathjs costs about 0.4 s.
- **The runner's process finds `mathjs` only through a traced `node_modules/mathjs` link** (verified 2026-11-29, #474). The server reaches an external package through Next's hashed link `.next/node_modules/mathjs-<hash>`, so its trace holds no plain `node_modules/mathjs`, and `import "mathjs"` in a child fails with `ERR_MODULE_NOT_FOUND` on Vercel. An `outputFileTracingIncludes` entry under `./node_modules/mathjs/` adds the link. Locally it always resolves; check it by copying a route's `.nft.json` files, symlinks kept, into an empty folder and importing there. A child's inherited stderr does not reach Vercel's logs.
- `math.Unit.isValuelessUnit(name)` tells a unit name (`m`, `km`, `N`, `g`, `T`) from a free one (`a`, `thrust`); a parsed program's `AssignmentNode`s and `FunctionAssignmentNode`s carry the assigned `name`.

Verified on 2026-11-06 for the answer keys (#249):

- **Restricting an instance.** `math.import({ range: thrower, ... }, { override: true })` on a `create(all)` instance disables those functions for nodes that instance's `parse` built, the `a:b` range syntax included. Take `const parse = math.parse` before overriding `parse` itself.
- **Scope wins over units.** `t^2 + 1` throws without a scope (`t` is the tonne), but evaluates with `t` in the scope Map. `2t` is 2 tonnes, and `m` alone a valueless unit. `A` is the ampere, so a program can't assign a matrix to `A`.
- `evaluate("x = 5")` returns 5; `format(matrix, { precision: 4 })` rounds each element; `squeeze([[2], [-3]])` gives `[2, -3]`; `sqrt(-x)` evaluates to a complex number.

One live call on `xiaomi/mimo-v2.6-flash` (gateway, DeepInfra) asked for a variant of the gold thrust Exercise with a program, a structured output of statement, solution, program and final answers by variable and unit. It answered in 15 s, 168 input and 172 output tokens, no reasoning, about $0.00005. The program ran, with the unit slip above.

One run of the `generate` task's real prompt (#183, medium reasoning, a new Problem for a Linear Algebra KC) failed twice with `Invalid left hand side of assignment operator = (char 37)`: about 30 s and 950 input / 450 output tokens for the first call, 16 s for the retry. The program was not kept then; a failed Problem now stores its last program.

Verified on 2026-12-14 with mathjs 15.3.0 (#638):

- **Units:** mathjs knows neither `Nm` nor `kNm`; `createUnit("Nm", { definition: "1 N*m", prefixes: "short" })` defines both. The runner uses its own `create(all)` instance for it.
- **`atan2`** throws on two quantities; `import({ atan2 }, { override: true })` can wrap it to take two quantities of the same kind (`atan2(3 m, 400 cm)`).
- **Variables named like a unit** (`F`, `h`, `b`, `A`, `V`, `yS`): an assigned name wins, so they work. Only a name the program also writes as a unit is wrong: `m = 2` with `300 m/s` computes `600 kg/s` silently. The parser shows it as an implicit multiplication (`implicit: true`) with the name as a later operand, so the runner refuses exactly that.
- **A plain number declared with a unit** counts as that unit; a different kind of unit still fails. The comparison with `solve` catches a wrong number.
