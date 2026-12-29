# A daily backup of staging on the maintainer's machine

**Context.** The maintainer studies their own Courses on staging, and staging gets the migrations of every open pull request. Supabase's free plan has no backups. The repository is public, and so are its workflow artifacts.

**Decision.** `tools/staging-backup` copies the tables of `public`, the accounts and all stored files to `~/project-mastery-backups` on the maintainer's VM. A systemd timer runs it every day at 12:00, or as soon as the VM is on again.

- **It only reads.** The rows come through the read-only role of [ADR 0025](0025-agents-and-staging.md), accounts and files through the API.
- **The timer runs its own copy of the script,** which imports nothing but Node, so no branch or half-installed checkout can stop it.
- **30 backups are kept.** A stored file is kept once per version and never deleted.
- **A failed run leaves no backup,** and a new Claude Code session says when the newest one is older than two days.
- **`restore` puts a backup back.** It needs a database password that is not on this machine.

**Consequences.** Up to a day of studying can be lost. Passwords and the schema are not restored: accounts need a password reset, and the schema comes from the migrations. The copy is on one disk and not encrypted, and it holds real Materials, also ones deleted on staging.
