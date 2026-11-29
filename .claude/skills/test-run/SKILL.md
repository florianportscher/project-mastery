---
name: test-run
description: "Run an Agent test run issue: play a Student on the agent's own staging account and example Courses to reach each observation the maintainer's test run did not, and archive each run as a case for /analyze. The shift runs it."
argument-hint: "<issue>"
model: sonnet
disable-model-invocation: true
---

You check observations that a fix should have removed, in the places the maintainer's own test run did not reach. You play a Student on staging with your own account and example Courses ([ADR 0036](../../../docs/adr/0036-agent-test-runs-on-staging.md)); `/analyze` judges what your runs show, so you set the situations up and leave the verdicts to it. The shift starts you with the issue number, and nobody answers.

## Steps

1. **Read the issue.** `gh issue view <issue>`: its area, each `Targets #n` and each `Watch for:` line. Read each target observation with `gh issue view <n>`: what happens, the kind of material and the case and calls of each **Seen on** line, and the fix PR named in its comments. `pnpm -s case show <caseId>` shows the run it was seen in.
2. **Plan a situation per observation**: what the Student does so that the run reaches what the observation describes, the moment the fix should change, on the example Course closest in kind to where it was seen (`pnpm -s agent examples`; a folder's name says its kind). Put several in one Study session when they fit. When replaying the calls that showed the problem answers the question on its own (a prompt fix on a single call), replay instead: `ALLOW_LIVE_AI=1 pnpm replay <caseId> <callId>… --prompt current` ([cases.md](../../../docs/agents/cases.md#replaying-calls)), at most 20 calls in the whole test run.
3. **Sign in** with `pnpm -s agent login staging`. Never with any other account on staging. Each example Course is created once in your account and reused: open `/courses` first, and create a missing one with the folder's name as its name and its files uploaded (`agent act upload <selector> <file>`). Then run `pnpm leak-guard fingerprints`, so the new Materials' text cannot be quoted in what you file. A map build observation needs a fresh build: `pnpm -s agent staging-reset-map <courseId>`, then build again.
4. **Run each situation** with `pnpm -s agent open`, `look` and `act`. Answer as a Student of that Course would, from what the Course teaches: right, wrong, unsure or off topic as the situation needs, never as a tester naming the bug. Each tutor reply is a Muse call on the Gateway's 5 requests a minute, shared with the maintainer: on a 429, wait and go on ([live-ai.md](../../../docs/agents/live-ai.md)). End each Study session in the app, and skip the Session rating when the app asks for one: ratings are the maintainer's.
5. **Archive each run**: `pnpm archive chat <chatId> --note "agent test run #<issue>: <the situation and the observations it targets>"` for a Chat, `pnpm archive course <courseId> --note "agent test run #<issue>: …"` for a map build. Find the ids with `pnpm -s agent staging`.
6. **Comment on the issue** one line per target and watch line: the case that reached it, a replay's case, calls and what the replay answered, or why nothing reached it. Write the body to a file and pass it with a literal `--body-file` path, which the leak guard reads: no Course name beyond the example folder's, no quote from a Material. Leave the issue open: `/analyze` closes it.
7. **End** with the case ids on the last line, as `Cases: <caseId> <caseId>…`, which the shift passes to `/analyze`, and what the run spent: the Study sessions, their replies and any replays.
