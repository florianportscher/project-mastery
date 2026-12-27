# Contributing

How to run the app on your computer and change it. The code is under the [PolyForm Noncommercial License](LICENSE).

## Run it locally

You need Node.js 24 (`.nvmrc`), pnpm (`corepack enable`) and Docker, for example [OrbStack](https://orbstack.dev) or [Docker Desktop](https://docs.docker.com/desktop/).

```bash
pnpm install
cp .env.example .env.local
pnpm db:start    # Supabase in Docker, with all migrations
pnpm db:status   # copy the URL, the publishable and the secret key into .env.local
pnpm dev         # http://localhost:3000
```

Sign up at [/login](http://localhost:3000/login); the confirmation email lands in Mailpit at [127.0.0.1:54324](http://127.0.0.1:54324).

**AI:** set `AI_PROVIDER=mock` in `.env.local` to run without a key: every call gets an invented answer. For real answers, create an `AI_GATEWAY_API_KEY` in the [Vercel dashboard](https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai%2Fapi-keys). Use your own test materials, never personal data. `.env.example` explains the other variables; tracing with Langfuse is optional.

<details>
<summary>Docker on Linux, including an OrbStack Linux machine</summary>

Install [Docker Engine](https://docs.docker.com/engine/install/) and add yourself to the `docker` group. If image pulls fail with "failed to convert whiteout file" on a btrfs root, set `{ "features": { "containerd-snapshotter": false }, "storage-driver": "btrfs" }` in `/etc/docker/daemon.json` and restart Docker.

</details>

## Change it

1. Branch from `main`. [ARCHITECTURE.md](docs/ARCHITECTURE.md#project-structure) says where code goes, and ESLint holds you to it.
2. Write the test with the change. Unit tests sit next to the file, browser tests in `e2e/`, database tests in `supabase/tests/`.
3. Run `pnpm check` (lint, types, format, unit tests, unused code). For the others:

   ```bash
   pnpm exec playwright install chromium   # once
   pnpm test:e2e                           # builds the app when needed
   pnpm db:test
   ```

4. Open a pull request with a [Conventional Commits](https://www.conventionalcommits.org) title. [pull-requests.md](docs/agents/pull-requests.md) says what its description holds.

A schema change is a new migration (`pnpm db:migration:new <name>`), with Row Level Security and tests for every new table, and regenerated types (`pnpm db:types`). GitHub Actions applies it to the hosted databases ([ADR 0030](docs/adr/0030-migrations-from-github-actions.md)).
