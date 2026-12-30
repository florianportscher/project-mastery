# Agents may read and change staging, never production

**Context.** Agents check their work on the local stack, with seeded test users and no real rows. Some problems only show on real Courses, which live in the staging project that previews use.

**Decision.** Three commands reach staging, with keys from `.env.local`:

- **`pnpm -s agent staging-sql "<query>"`** runs one read-only statement as a Postgres role that can only read, inside a read-only transaction, with at most 200 rows of output.
- **`pnpm -s agent trace … --staging`** explains a recorded run step by step, through the same read-only role.
- **`pnpm -s agent staging-write "<POST|PATCH|DELETE> <table>?<params>" '<json>'`** changes rows through the REST API. It takes table names only, and `PATCH` and `DELETE` need a filter, so one call cannot rewrite or empty a table.

Schema changes reach staging only through migrations ([ADR 0030](0030-migrations-from-github-actions.md)). Agents have no key for production.

**Consequences.** `staging-write` bypasses Row Level Security and has no undo, so agents change only what the task needs and name it. Rows an agent reads enter its context and transcript, so staging holds only data the maintainer accepts there, and real course text from it must not reach this public repository ([ADR 0034](0034-leak-guards-for-real-materials.md)).
