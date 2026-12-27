# Migrations and releases from GitHub Actions

**Context.** Migrations applied by hand cost the maintainer's time, and a key that can change a schema had to live where agents work.

**Decision.** GitHub Actions applies migrations, with one script for both databases (`.github/workflows/migrate.sh`).

- **Staging:** when a PR with migrations is ready for review, and on every push to it (`migrate.yml`). The PR's preview then runs on the migrated database.
- **Production:** only when the maintainer releases with Actions → Release → Run workflow (`release.yml`): migrate, then deploy, then tag the commit and write release notes from the merged PRs. The environment `database-production` holds the database and Vercel secrets, requires the maintainer's approval and allows only `main`. A failed migration stops the deploy. A merge to `main` releases nothing.

The CLI refuses a database whose history has versions the checkout lacks: staging can hold another PR's migrations, and both hold the 108 migrations that the baseline of December 2026 replaced. So the script writes an empty placeholder file for each of them, in the job's checkout only, and pushes with `--include-all`.

**Consequences.** No agent holds a key that can change a schema, start a release or approve one, and the maintainer runs no command. Any PR's workflow can read the staging secret, which is accepted because staging holds no production data. Migrations stay backward compatible for one release, because a rollback runs the old code on the new schema. Undoing a migration stays manual work.
