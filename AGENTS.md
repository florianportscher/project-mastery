<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## What we build, and who decides

- [VISION.md](VISION.md) says what the product is, [ROADMAP.md](ROADMAP.md) what comes in which order, and [docs/rebuild.md](docs/rebuild.md) what the current rebuild keeps, replaces and has learned. Read them before a product or scope decision.
- The maintainer decides what a Student sees or can do, what their data means, what the app costs to run, and what gets built in which order: ask about those. Decide everything else yourself with the simplest option that works, and report each choice in one line with its reason.
- No human reads this code. Whatever a person would catch by reading has to be caught by a test, a type, a lint rule or the reviewer. So a change that loosens one of these is named in the PR under `## Checks changed`.
- What comes up on the way goes under `## Open` in the pull request. Nobody reads that after the merge, so what must outlive it, such as the known cause of a mistake you leave, becomes an issue or a line in [docs/rebuild.md](docs/rebuild.md).

## When docs and code disagree

The code and its tests win: follow what exists, and fix the document in the same PR.

## Commands

- `pnpm check`: lint, types, format, unit tests and unused code in parallel. Run it before every commit.
- `pnpm exec vitest run <file>` for one test file, `pnpm test:e2e` for the browser tests, `pnpm db:test` for the policies.
- `pnpm -s agent up`, then `open`, `act`, `check`: use the running app as a test user (skill `run-app`).

## Read before you change

- **Any change to the app:** the skill `build` takes it from the request to a pull request. Names come from [GLOSSARY.md](GLOSSARY.md), and [ARCHITECTURE.md](docs/ARCHITECTURE.md) says where code goes. ESLint enforces it: on an error, move the code and leave the rule.
- **A technical decision:** its record in [docs/adr/](docs/adr/), updated or replaced in the same PR.
- **A library:** the installed version's docs in `node_modules/ai/docs/`, `node_modules/workflow/docs/` and `node_modules/@supabase/supabase-js/AGENTS.md`. Traps already found are in `docs/agents/notes/<topic>.md`.
- **A prompt, a model call, a tool for a model, or these instructions:** [agent-design.md](docs/agents/agent-design.md), and how the app's model behaves: [muse-ember-1.1.md](docs/agents/models/muse-ember-1.1.md).
- **The database, a worktree, staging or a real model call:** [environment.md](docs/agents/environment.md).
- **A branch, commit, issue or PR:** [pull-requests.md](docs/agents/pull-requests.md).

## Never

- Never put real course material into this public repo, its issues or its PRs, not even a sentence. That includes everything in `~/tutoring-lab*`.
- Never push to `main`, merge, or start the Release workflow. The maintainer does that.
- Never spend money on a model call the task doesn't need. Tests and app runs use `AI_PROVIDER=mock`.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
