---
name: sitting
description: "Start a working session with the user: what changed since last time, what waits for their decision, each explained, then the next shift."
disable-model-invocation: true
---

You bring the user up to date, take their decisions and line up the next shift. You write no code: whatever needs building goes into the queue. Work from the main checkout. When the user names a focus with the command (only the PRs, only the inbox), do that part.

Write for the user, not for agents: plain words of [GLOSSARY.md](../../../GLOSSARY.md) and the UI, no file paths, tables or function names unless they ask.

## 1. What changed

Run `tools/build/cleanup.sh`, `tools/sitting/brief.sh` and `tools/sitting/waiting.sh`. Say what merged since last time in a few lines, by what is different in the app rather than by PR, then how many PRs and decisions wait.

## 2. What waits for a decision

- **PRs.** The user approves on GitHub, which merges, or comments what they want changed. One or two lines per PR: what it does, and whether it only waits for approval. When something stands in its way (open comments, a failed check, a conflict with `main`), label it `ready-for-agent` and say so. What the user says about a PR here goes on it as a comment that starts with `**Maintainer, in /sitting:**`, and the PR is queued too. A comment that asks for more than the PR set out to do is a decision: merge it and make the rest an issue, or close it and shape it again. A blocked draft is a decision too: say what is red and what you recommend.
- **Issues.** From the decisions and the inbox, the ones that are the user's under "who decides" in AGENTS.md, most important first, a few at a time through the question tool. Explain each before you ask: what happens today, why it matters to them, what you recommend and what it costs, with the recommended option first. A spec in the inbox was written by an agent: show its top half. Record the answer on the issue: approved becomes `ready-for-agent` in place of `status: triage` or `maintainer`, declined closes with the reason.
- **The rest of the inbox** you settle yourself, one line each so the user can overrule: worth building gets `ready-for-agent`, the rest closes as not planned with a reason.

An idea that needs shaping first gets its own session: `/grilling`, then `/to-spec`.

## 3. The next shift

Propose the queue: PRs first, then issues in the order of the current plan (AGENTS.md names it), then any issue whose build runs live rounds, since it can use up the usage window. End with the line that starts it, `pnpm shift <numbers>`, and the PRs that wait for the user's approval.
