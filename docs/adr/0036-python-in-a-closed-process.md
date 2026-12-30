# A model's Python runs in a closed process of our own

**Context.** The tutor calculates with Python instead of in its head: when it solves a task, checks an answer, plans a chapter and checks its facts. The code is written by a model that has read a Student's file and answer, so it can be anything, and the server that would run it holds the key that opens every Student's data.

**Decision.** `src/lib/python/run-python.ts` runs each piece of code in [Pyodide](https://pyodide.org) (Python as WebAssembly, with numpy and sympy) inside a Node process started for it and killed after it.

- **Nothing to steal:** the process gets an empty environment, and Python sees no JavaScript objects.
- **Nothing to reach:** Node's permission model lets the process read only Pyodide's own folder. It can't write, start a process or open another file, also when code gets out of Python. Making code from strings is off in it.
- **Nothing to use up:** 20 seconds, 512 MB of WebAssembly memory and 4,000 characters of output.
- **Without Python the work goes on:** if the process can't start, the model is told to calculate by hand.
- **The packages come with the install** (`tools/python-packages.mjs`), so no run downloads anything. The files are traced into the workflow's function by `next.config.ts`.

Tests try the ways out: the environment, files, processes, the network and the constructor trick (`run-python.test.ts`).

**Consequences.** It is free and adds no provider. A run takes 1 s, 4 s with sympy, and up to 300 MB beside the function's own. Node's permission model is no complete sandbox by its own docs; WebAssembly is the first wall and it the second. One package more means one line in the tool. If it turns out not to run on Vercel, Vercel Sandbox has a free allowance and can take the place of this one function. Drawings with matplotlib are left out: a chapter's drawings are data that our own code draws.
