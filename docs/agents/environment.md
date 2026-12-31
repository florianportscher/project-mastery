# Environment

## Worktrees

A session that changes code works in its own worktree under `.claude/worktrees/`. Claude Code creates it from `origin/main` (`EnterWorktree`, or `claude --worktree <name>`) and copies `.env.local` (`.worktreeinclude`). Then run `pnpm install` once and name the branch: `git branch -m feat/short-name`. For an existing PR, run `gh pr checkout <n>` inside the worktree.

- The Git stash is shared by all checkouts. Commit instead.
- `pnpm -s agent up` and Playwright pick a free port for each checkout, so leave `PORT` unset. Email links always point to port 3000.
- Local Supabase bind-mounts files from the checkout that started it. When that worktree is gone, every request to port 54321 fails with `ECONNREFUSED`: run `pnpm db:stop`, then `pnpm db:start`. The data stays.

## Local database

All checkouts share one database, which holds only test data.

- **New migration:** `pnpm db:migration:new <name> </dev/null` (it waits for input otherwise), write it, `pnpm exec supabase migration up --local --include-all`, `pnpm db:types`, and tests for its policies in `supabase/tests/`.
- **A new table is closed to everyone:** enable Row Level Security, write the policies, and grant `authenticated` only what they allow. A function needs its own `grant execute`.
- **A pushed migration is final.** A ready PR has already run it on staging, which never runs the same version twice. A correction is a new migration file.
- **Another branch's migration** stops this with `MigrationMissingLocalError`. `pnpm db:reset` rebuilds the database from your checkout. It also wipes what another running session put there, so check for one first.
- **The developer view** (`/developer`) needs the flag: `pnpm -s agent sql "update public.profiles set developer = true where id = (select id from auth.users where email = 'student@example.com')"`.
- **What a run did:** `pnpm -s agent trace` lists the runs, `trace <run>` explains one step by step with its calls (joined by `+` when they are one conversation) and, for a topic, a planning or questions, how long the Student waited for what, `trace <run> materials` puts each Material's sections beside their topics, `trace <run> topic <t5>` follows a topic back to its calls, `trace call <id>` prints a call with its tool calls and their results. `--staging` reads the maintainer's real Courses. Start here when topics or parsed text are bad.
- `psql` is not on the host: `docker exec -i supabase_db_project-mastery psql -U postgres`, or `pnpm -s agent sql "<query>"`.
- A migration must work with the released code for one release: add first, drop a release later ([ADR 0030](../adr/0030-migrations-from-github-actions.md)).

## Real model calls

They cost the maintainer's money, through Vercel AI Gateway ([ADR 0006](../adr/0006-ai-cost.md)). One call costs $0.0005 to $0.01, a preparation of a large Course $0.15 to $0.18. So send the one step you ask about, and go in this order, from free to expensive:

1. **Read what the call is sent (free).** Run the step in the app on the mock, then `pnpm -s agent trace call <id>`, or `pnpm -s agent try … --dry`. Input that is wrong, missing or out of order looks like a bad model.
2. **Look it up (free)** in [models/muse-ember-1.1.md](models/muse-ember-1.1.md). Say what you expect and how many calls you plan. Make none when the file already answers the question.
3. **Make one call** with `pnpm -s agent try`: on the input of a recorded call, also one of a mock run or of `--staging`, or on a short text that you invent around the hard case. Every new or changed prompt gets at least this one before its PR.
4. **Ask three times (`--times 3`)** only when the answer isn't what you expected, or the model file says that this step differs from run to run.
5. **Do one whole run at the end,** and only if several steps changed: `pnpm -s agent up --live` with the invented course in `tools/agent/test-course` (10 pages). Reading and preparing it costs about $0.012, a first topic up to its chapter $0.03 and four minutes. Never prepare the maintainer's Course: that run is theirs.
6. **Write down what surprised you** in the model file, in the same PR. The PR says what ran with the real model and what it cost.

- **Limits:** `try` stops at $0.10 for a branch, `up --live` at about $0.10 a day for each test user. For more, ask.
- **Kept answers:** `try` doesn't pay again for a call that was answered, on any branch, and keeps everything in `~/project-mastery-tries`, outside the repo, because it can hold real course material. Never quote it.
- Read the error's body before you act on it. 401: key missing or wrong. 402: credit used up, so stop calling and say what stayed unverified. 403: the free credit does not serve this model. "Team budget exceeded", as a `GatewayInternalServerError`: the maintainer has to raise the budget in Vercel, even with credit left. 429: rate limit, wait as long as `retry-after` says. 400: malformed, or input the model doesn't take.
- When a provider does something the mock doesn't, add it to the mock and to a note.

## Staging and production

- Previews run on the staging project, with the maintainer's own Courses. `pnpm -s agent staging-sql "<query>"` reads it, `staging-write` changes rows and has no undo ([ADR 0025](../adr/0025-agents-and-staging.md)). Change only what the task needs and name it.
- **Backup:** a timer on the maintainer's VM copies staging to `~/project-mastery-backups` every day at 12:00 ([ADR 0035](../adr/0035-daily-backup-of-staging.md)). Never delete anything there. `pnpm -s staging-backup` makes one now, for example before a risky migration. After a change to `tools/staging-backup`, run `pnpm -s staging-backup install` again: the timer uses its own copy.
- **Restore,** only when the maintainer asks: `RESTORE_DATABASE_URL=<string from them> pnpm -s staging-backup restore <folder>`. Make a backup first: it replaces all rows of the tables in the backup, empties newer tables that point to them, and puts replaced files back. When a column is missing it stops before any row changes, but accounts may already be created again; repair the schema with a migration and run it again. Those accounts need a password reset.
- Nobody but the release workflow touches production.
