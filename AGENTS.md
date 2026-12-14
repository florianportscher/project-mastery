<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Product vision

[VISION.md](VISION.md) defines what this product is, what it is not and how learning works in it. Read it before any product, UX or scope decision: proposing or planning features, writing issues, designing flows, UI or AI tutor behavior, or deciding between options that change what the user experiences. It is not needed for purely technical work such as implementing a well-specified issue, refactoring, fixing bugs, tooling or code review.

[ROADMAP.md](ROADMAP.md) holds the long-term plan. Read it before proposing or ordering work.

## Who decides

The maintainer decides what a Student sees or can do, what their data means, what the app costs to run, and what gets built in which order: ask about those. Decide everything else yourself (schema, modules, libraries, thresholds) with the simplest option that works, and report each choice in one line with its reason. Every idea, problem, follow-up or open question becomes an inbox issue the moment it comes up, in every session (`pnpm nit`, [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md)); you stay on the task.

## Domain language

Name domain concepts in code, issues and UI with the terms in [GLOSSARY.md](GLOSSARY.md), and avoid the synonyms it lists.

## Architecture

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) records the stack, and [docs/adr/](docs/adr/) the technical decisions behind it, one ADR each. Read them before adding a dependency, introducing a new service or pattern, or changing how data, auth, AI calls or background jobs work. Changing a recorded decision means updating its ADR, or superseding it with a new one, in the same PR.

Where code goes is defined in [Project structure](docs/ARCHITECTURE.md#project-structure) and enforced by ESLint. Read that section before creating files or folders. When a lint error reports a boundary or structure violation, move the code to where the message says; do not disable the rule or add exceptions.

## Knowledge map and tutoring

[docs/features/knowledge-map.md](docs/features/knowledge-map.md) describes how the Knowledge map is made: data flow, model calls, how prompts get built. Read it before changing parsing or the map build, and update it in the same PR.

Tutoring is being rebuilt from scratch. [docs/tutoring-blueprint.md](docs/tutoring-blueprint.md) says how it behaves, [docs/tutoring-technical-design.md](docs/tutoring-technical-design.md) how it is built. Read both before specifying, building or judging anything a Student learns with: plan, chapters, graph, tasks, feedback, sessions, Mock exam. They win where VISION.md, GLOSSARY.md or an ADR describes tutoring differently. A change to what they decide updates them in the same PR.

[ADR 0037](docs/adr/0037-tutoring-from-chapters-tasks-and-calculated-state.md) records the decision. The old tutoring (Chats, Questions, Attempts, recall bands, the Ranking) is gone: design the new one from the two documents above alone, and [docs/features/tutoring.md](docs/features/tutoring.md) says where each part of the new one lives. Do not take code or documents of the old one from git history.

## Library docs

Like Next.js, these packages ship documentation that matches the installed version. Read it before writing code against them instead of relying on memory:

- AI SDK: `node_modules/ai/docs/`, and `node_modules/@ai-sdk/<provider>/docs/` for providers
- Vercel Workflow: `node_modules/workflow/docs/`
- Supabase client: `node_modules/@supabase/supabase-js/AGENTS.md`

Gotchas that earlier work verified live in `docs/agents/notes/<topic>.md`: read the note for a library too, when there is one.

## Agent harness

[docs/agents/harness.md](docs/agents/harness.md) sets how this repo equips agents. Read it before changing skills, agent definitions, hooks, `tools/` or `docs/agents/`.

## Agent worktrees

In an agent worktree (`.claude/worktrees/`), read [docs/agents/worktrees.md](docs/agents/worktrees.md) before your first command: it covers setup, the commands the worktree guard accepts, and the database, AI quota and ports that parallel agents share.

## Git workflow

- Conventional Commits for commit messages and PR titles.
- Every change goes through a PR against `main` that the maintainer approves; never push to `main` or merge without that approval (the exception: Dependabot's minor and patch PRs outside `next-react` merge themselves). Read [docs/agents/pull-requests.md](docs/agents/pull-requests.md) before creating a branch or opening a PR.
- Specs are GitHub issues: read [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md) before creating, reading or closing one.

## Live AI calls

Tests and app runs use `AI_PROVIDER=mock`. Read [docs/agents/live-ai.md](docs/agents/live-ai.md) before any command that calls a real model: a smoke check or a single provider call.

## Staging database

To diagnose a wrong map, start with `pnpm -s agent inspect <courseId>` (suspect spots first, then Materials, Chunks, Units, KCs, Exercises, Topics, Build and model calls; `inspect <courseId> call <callId>` prints one call's input and output).

The staging project holds real data: `pnpm -s agent help` lists the commands that read it and the one that writes to it, and writes have no undo. Read [ADR 0025](docs/adr/0025-staging-for-agent-review.md) and [ADR 0029](docs/adr/0029-agent-writes-to-staging.md) first.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
