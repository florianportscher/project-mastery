# Commands

Every command and slash skill of this repo, one line each, for the maintainer and for agents. `tools/commands-doc.test.ts` fails `pnpm check` when a `package.json` script or a `.claude/skills/` folder is missing here, so adding one means adding its line. Details live where the owner is named, not here.

## Daily work

| Command                              | What it does                                                                     |
| ------------------------------------ | -------------------------------------------------------------------------------- |
| `pnpm sitting`                       | Starts a `/sitting` session (Sonnet): PRs and inbox, then the next shift         |
| `pnpm shift <issues>`                | Starts a `/build` session (Haiku) on the given spec issues                       |
| `pnpm garden [--areas N]`            | Starts a `/garden` session (Sonnet) on the N areas that changed most (default 2) |
| `pnpm nit "<title>" [--body-file F]` | Files an inbox issue and lists similar open issues                               |
| `pnpm check`                         | Lint, typecheck, format check, unit tests and knip: what a PR must pass          |
| `pnpm dev`                           | Starts the dev server                                                            |
| `pnpm build`                         | Production build                                                                 |
| `pnpm start`                         | Serves the production build                                                      |

## Checks and tests

| Command                 | What it does                                                    |
| ----------------------- | --------------------------------------------------------------- |
| `pnpm lint`             | ESLint, no warnings allowed                                     |
| `pnpm lint:fix`         | ESLint with autofix                                             |
| `pnpm typecheck`        | Generates route types, runs `tsc`                               |
| `pnpm format`           | Formats with Prettier                                           |
| `pnpm format:check`     | Checks formatting without changing files                        |
| `pnpm test`             | Unit tests in watch mode                                        |
| `pnpm test:run`         | Unit tests once                                                 |
| `pnpm test:e2e`         | Playwright tests; rebuilds the app first when the code is newer |
| `pnpm db:test`          | Database tests (Row Level Security) in `supabase/tests/`        |
| `pnpm db:lint`          | Lints the local database schema                                 |
| `pnpm leak-guard`       | Git hook checks for document files and quoted real Materials    |
| `pnpm tutoring:confirm` | Confirms one box of How tutoring works after its code changed   |

## Local database

| Command                        | What it does                                           |
| ------------------------------ | ------------------------------------------------------ |
| `pnpm db:start`                | Starts local Supabase in Docker and applies migrations |
| `pnpm db:stop`                 | Stops it                                               |
| `pnpm db:status`               | Prints its URLs and keys                               |
| `pnpm db:reset`                | Recreates the local database from migrations           |
| `pnpm db:migration:new <name>` | Creates an empty migration file                        |
| `pnpm db:types`                | Regenerates `src/lib/supabase/database.types.ts`       |

In an agent worktree the local database is shared: see [worktrees.md](worktrees.md).

## Drive the app, read staging

`pnpm -s agent help` is the full, current list and the only place that explains each subcommand. In short:

| Command                                                                     | What it does                                                                                                                                                                                                                                                   |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm -s agent up` · `down` · `status`                                      | Start and stop the local stack and dev server                                                                                                                                                                                                                  |
| `pnpm -s agent up --mock-fault <error\|timeout\|empty\|malformed>`          | Restart the dev server so every mock model call fails that way; `up` alone turns it off                                                                                                                                                                        |
| `pnpm -s agent up --standalone`                                             | Serve a standalone `next build` (into `.next-standalone/`, a minute or more to build) instead of `next dev`, so a dependency that file tracing drops fails locally as on Vercel; `check`, `routes` and error reports need `next dev`; `up` alone switches back |
| `pnpm -s agent login` · `open` · `act`                                      | Drive the app in a browser as a test user, with compact page snapshots                                                                                                                                                                                         |
| `pnpm -s agent login staging`                                               | Sign in on the staging deployment as the agent's own Student, for agent test runs ([ADR 0036](../adr/0036-agent-test-runs-on-staging.md))                                                                                                                      |
| `pnpm -s agent check` · `sql` · `mail`                                      | Compile and runtime errors, SQL with Row Level Security, the latest email                                                                                                                                                                                      |
| `pnpm -s agent staging*`                                                    | Read the staging project, and write to it for testing ([ADR 0029](../adr/0029-agent-writes-to-staging.md))                                                                                                                                                     |
| `pnpm -s agent staging-reset-map <id>`                                      | Archive, then delete a Course's whole map build on staging; Materials and chunks stay                                                                                                                                                                          |
| `pnpm archive course <courseId> [--note "…"]`                               | Keep a Course's current map build as a case in the private cases repo ([cases.md](cases.md))                                                                                                                                                                   |
| `pnpm archive session <sessionId> [--note "…"]`                             | Keep a session with its chapter, tasks, answers, results and model calls as a case ([cases.md](cases.md))                                                                                                                                                      |
| `pnpm archive runs`                                                         | Archive each finished map build of the maintainer (`STAGING_MAINTAINER_EMAIL`) and each flagged session without a case; add "Send to developer" notes to their cases; `/sitting` and `/analyze` run it first                                                   |
| `pnpm -s case list` · `show <caseId>` · `call <caseId> <callId>`            | Read archived cases: a map build as `inspect` shows it, a session with its chapter, tasks and calls, one call's prompt and answer                                                                                                                              |
| `pnpm -s case scan <caseId>` · `trace <caseId> [--html]` · `cards <caseId>` | Read a session case: the spots worth a look, its events in time order, the chapter and tasks without solutions                                                                                                                                                 |
| `pnpm -s case cite <caseId> <issue>…` · `analyzed <caseId>`                 | Record the observation issues a case shows in its manifest · set its `analyzedAt`                                                                                                                                                                              |
| `pnpm -s agent inspect <courseId>`                                          | A Course's stored map build and its model calls as text: the first stop for a wrong map                                                                                                                                                                        |
| `pnpm -s agent walk <dir> [--shots]` · `walk diff <a> <b>`                  | Seed data, snapshot every page as `student` (main pages as `classmate`); `--shots` also saves each student page at 1280×800 and 390×844, light and dark; `diff` prints `same: N pages` or each changed page                                                    |

## Live AI and evals

These call real models and cost money; read [live-ai.md](live-ai.md) first.

| Command                          | What it does                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------ |
| `pnpm smoke <name>`              | Runs one feature path once on a real model and checks it                             |
| `pnpm gold <command>`            | Pulls, seeds or lists the gold Course snapshots in `evals/gold/`                     |
| `pnpm replay <caseId> <callId>…` | Sends archived calls of a case again with the current prompts ([cases.md](cases.md)) |
| `pnpm langfuse:models`           | Pushes the model prices in `src/lib/ai/prices.ts` to Langfuse                        |

## Slash skills

Started in a Claude Code session. They live in `.claude/skills/`.

| Skill                 | What it does                                                                                                                                          |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/sitting`            | Goes through the PRs and the inbox with you and lines up the next shift                                                                               |
| `/to-spec`            | Turns a grilling session's decisions into a one-page spec issue                                                                                       |
| `/analyze`            | Turns archived cases into observation issues with their layer, without fixes, and closes, reopens or keeps fixed observations and the test run (Opus) |
| `/build`              | Builds queued issues end to end, one worktree each, and opens PRs                                                                                     |
| `/garden`             | Simplifies the most changed areas structure first, hunts their bugs on mock AI, opens one PR                                                          |
| `/grilling`           | Stress-tests a plan or decision by questioning you                                                                                                    |
| `/wait-what`          | Re-pitches the last message when it did not land                                                                                                      |
| `/reality-check`      | Tests the product and `ROADMAP.md` against evidence, writes `docs/reality-checks/`                                                                    |
| `/showcase`           | Brings README, screenshots and repo description up to date                                                                                            |
| `/run-app`            | Runs and drives the app with `pnpm -s agent`                                                                                                          |
| `/domain-modeling`    | Edits `GLOSSARY.md` and the ADRs                                                                                                                      |
| `/langfuse`           | Reads and changes Langfuse data and docs                                                                                                              |
| `/writing-for-agents` | Rules for writing skills, `AGENTS.md` and `CLAUDE.md`                                                                                                 |
| `/retro`              | Reviews recent agent runs, every 14 days as a shift routine                                                                                           |
| `/test-run`           | Plays a Student on the agent's own staging account to check the observations of an **Agent test run** issue, archives each run as a case (Sonnet)     |

## Scripts the skills call

| Command                                      | Owner                                                                                                                                                                                                |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tools/build/setup.sh <issue>`               | `/build`: prepares the worktree and branch                                                                                                                                                           |
| `tools/build/ready.sh <pr> <body>`           | `/build`: marks a PR ready and arms auto-merge                                                                                                                                                       |
| `tools/build/cleanup.sh [--dry] [issue ...]` | `/build`: removes worktrees and local branches whose PR is merged or closed, or whose upstream is gone with no PR; keeps any with changes, an open PR or a failed PR lookup; `--dry` removes nothing |
| `tools/shift/session.sh <model> "<prompt>"`  | `/build`: runs a shift job (analysis, routine, agent test run) as its own session and prints its last message                                                                                        |
| `tools/sitting/brief.sh [--dry]`             | `/sitting`: the opening briefing (Goal, Your turn, Since, Due, Inbox); keeps one milestone per Now item of ROADMAP.md                                                                                |
| `tools/sitting/waiting.sh [pr ...]`          | `/sitting`: what stands in the way of each waiting PR                                                                                                                                                |
| `pnpm -s retro`                              | `/retro`: digests recent Claude Code runs                                                                                                                                                            |
| `tools/garden/setup.sh [areas]`              | `/garden`: prepares the worktree, lists closed garden PRs to record and the areas                                                                                                                    |
| `pnpm -s garden:areas`                       | `/garden`: areas with change counts and numbers; `map` for an area's structure; `pick`, `measure`, `write`, `reject`, `rejected` for the ledger and report                                           |

`pnpm prepare` installs the Git hooks and runs by itself on `pnpm install`.
