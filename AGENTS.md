<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## What we build, and who decides

- [VISION.md](VISION.md) says what the product is: read it before a product, UX or scope decision. [ROADMAP.md](ROADMAP.md) says what comes in which order; the sprint until 3 January is [#665](https://github.com/florianportscher/project-mastery/issues/665).
- The maintainer decides what a Student sees or can do, what their data means, what the app costs to run, and what gets built in which order: ask about those. Decide everything else yourself with the simplest option that works, and report each choice in one line with its reason.
- Every idea, problem or open question becomes an inbox issue the moment it comes up (`pnpm nit`, [issue-tracker.md](docs/agents/issue-tracker.md)); you stay on the task.

## Read before you change

- **Names** in code, issues and UI: [GLOSSARY.md](GLOSSARY.md).
- **Code:** [ARCHITECTURE.md](docs/ARCHITECTURE.md) has the stack and [where code goes](docs/ARCHITECTURE.md#project-structure). ESLint enforces the boundaries: on an error, move the code and leave the rule. A changed decision updates or supersedes its [ADR](docs/adr/) in the same PR.
- **Parsing or the map build:** [knowledge-map.md](docs/features/knowledge-map.md), updated in the same PR.
- **Tutoring:** [the blueprint](docs/tutoring-blueprint.md), [the technical design](docs/tutoring-technical-design.md) and [tutoring.md](docs/features/tutoring.md) describe what is built today, and a PR that changes it updates them. What comes next is decided in the tutoring lab, [#669](https://github.com/florianportscher/project-mastery/issues/669).
- **Libraries:** the installed version's docs, in `node_modules/ai/docs/`, `node_modules/@ai-sdk/<provider>/docs/`, `node_modules/workflow/docs/` and `node_modules/@supabase/supabase-js/AGENTS.md`. Verified gotchas are in `docs/agents/notes/<topic>.md`.
- **Prompts, model calls, tools for a model, agents**, in the app or for coding agents: [agent-design.md](docs/agents/agent-design.md), what recent evidence says works, before you design or change one.
- **Skills, agents, hooks, `tools/`:** [harness.md](docs/agents/harness.md).

## Working

- In `.claude/worktrees/`, read [worktrees.md](docs/agents/worktrees.md) before your first command.
- Changes reach `main` only through a PR the maintainer approves: read [pull-requests.md](docs/agents/pull-requests.md) before creating a branch. Commits and PR titles are Conventional Commits.
- Tests and app runs use `AI_PROVIDER=mock`. Read [live-ai.md](docs/agents/live-ai.md) before any command that calls a real model.
- Staging holds real data, and writes have no undo: read [ADR 0025](docs/adr/0025-staging-for-agent-review.md) and [ADR 0029](docs/adr/0029-agent-writes-to-staging.md) first. For a wrong map, start with `pnpm -s agent inspect <courseId>`.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
