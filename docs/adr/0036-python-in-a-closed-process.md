# A model's Python runs in a closed process of our own

**Context.** The tutor calculates with Python instead of in its head: when it solves a task, checks an answer, plans a chapter and checks its facts. The code is written by a model that has read a Student's file and answer, so it can be anything, and the server that would run it holds the key that opens every Student's data.

**Decision.** `src/lib/python/run-python.ts` runs each piece of code in [Pyodide](https://pyodide.org) (Python as WebAssembly, with numpy and sympy) inside a Node process started for it and killed after it.

- **Nothing to steal:** the process gets an empty environment, and Python sees no JavaScript objects.
- **Nothing to reach:** Node's permission model lets the process read only Pyodide's own folder. It can't write, start a process or open another file, also when code gets out of Python. Making code from strings is off in it.
- **No network:** Python can reach Pyodide's JavaScript, whose loader and sockets use Node's. Node 24 has no permission for the network, so the process replaces connecting, listening, sending and looking up names before Pyodide starts. When the app moves to a Node with a network permission, use that instead.
- **Nothing to use up:** 20 seconds, 512 MB of WebAssembly memory and 4,000 characters of output. A step starts no run that it might not finish within its time on Vercel.
- **Without Python the work goes on:** if the files are missing or the process can't start, the model is told to calculate by hand.
- **The packages come with the install** (`tools/python-packages.mjs`), so no run downloads anything. The files are traced into the workflow's function by `next.config.ts`.

Tests try the ways out: the environment, files, processes, the network and the constructor trick (`run-python.test.ts`).

**Consequences.** It is free and adds no provider. A run takes 1 s, 4 s with sympy, and up to 300 MB beside the function's own. Node's permission model is no complete sandbox by its own docs, and the closed network is our own code; WebAssembly is the first wall and they are the second. One package more means one line in the tool. If it turns out not to run on Vercel, Vercel Sandbox has a free allowance and can take the place of this one function. Drawings with matplotlib are left out: a chapter's drawings are data that our own code draws.
