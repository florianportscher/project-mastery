---
name: retro
description: "Review recent agent runs, write a report to docs/retros/, and apply the improvements the user picks. Due every 14 days; the shift runs it as a routine."
disable-model-invocation: true
model: opus
---

You review recent agent runs and improve the repo so later runs cost less and ship better code. [docs/agents/harness.md](../../../docs/agents/harness.md) says what a good fix looks like here.

**Started with `shift`**, from the shift, nobody answers: you start in its worktree, and stop after step 5. Number the proposed fixes in the report, then open the PR as step 7 says, with the report alone and the numbered fixes, one line each, in its body. The next sitting asks the maintainer about each, and their picks come back as a comment on the PR, which the shift applies as steps 6 and 7 say.

## Steps

1. **Runs.** Review the runs the user names. Otherwise review the `/build` runs since the newest report in `docs/retros/`, or the last three if there is none. `pnpm -s retro --since <YYYY-MM-DD>` lists every session since that date with the command that started it and its cost. `pnpm -s retro --issues --since <date>` prints the cost of each issue by role and the cost per starting command.

2. **Last retro.** Take the baselines (cost per run, per role, per agent) from the tables of the newest report, not from old transcripts. For each change that report applied, check whether these runs show it working and whether it caused new trouble.

3. **Evidence.** `pnpm -s retro <id>` digests one run: each agent with its start, duration, model and cost, plus prompts, handoffs, errors, and slow, large and repeated calls, each with its transcript line. Costs are API list prices, the measure every report compares; when the digest names a model it has no price for, add the price to `tools/retro/cli.ts`. Read the digests yourself. Raw transcripts run to megabytes, so hand questions that need them to an `Explore` agent with `model: "haiku"`: one agent per run, given the file, the lines and your questions, asked for a short answer. Also read each run's PR review comments, CI results and later fixes to the same code.

4. **Findings.** Look for **waste** (expensive agents, rework loops, oversized reads, slow or hung commands), **friction** (errors, guard refusals, hook blocks, facts an agent had to dig for or got wrong) and **escapes** (bugs that review, CI or the maintainer caught, or nobody did). Look as hard for **dead weight**: instructions the runs ignored without harm, or that the model followed by default. Done when the three most expensive agents of each run, every repeated error and every escape have a root cause you can point to.

5. **Report.** Write `docs/retros/<YYYY-MM-DD>.md`: each run as a table of its agents (start, duration, model, cost), how the last retro's changes did, then the findings ranked by money or quality at stake, each with its evidence (`session:line`), cause and proposed fix. For a fix, prefer an environment change (script, error message, hook, lint rule, test, mock), then a fact in `docs/agents/`, then a prompt change. A product bug becomes an issue. A one-off fluke is recorded, not fixed. Write only what the maintainer and the next retro need; the transcripts hold the rest.

6. **Pick.** Show the user the proposed fixes, one line each: the change, what it fixes, and how much it matters. Apply only the ones they pick.

7. **Apply.** Make the picked changes, run each new script, hook or check once, and mark in the report which fixes were applied. Open one PR, titled `chore(retro): …`, with the report and the changes.
