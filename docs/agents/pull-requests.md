# Pull requests

Every change reaches `main` through a PR that the maintainer reviews and squash-merges. Agents push branches and open PRs; they never push to `main`, and a PR merges only on the maintainer's approval. `/build` arms auto-merge (`gh pr merge <pr> --auto --squash`), so that approval is the merge.

**The one exception:** a Dependabot PR whose updates are all minor or patch, in any group except `next-react`, arms its own auto-merge (squash) when it opens (`.github/workflows/dependabot-automerge.yml`) and merges once the required checks pass. Majors and the `next-react` group stay manual.

The maintainer reviews on GitHub: they read the PR, try it on its Vercel preview, which runs on the staging project with their own Courses, and approve it or comment on it. A comment is a change request, built on the same branch by the next shift (`/build`). They run no command for a review: what a command can check is yours to run before the PR is ready.

- **Branch:** `<type>/<issue>-<kebab-description>`, or `<type>/<kebab-description>` without an issue. The type is a Conventional Commits type: `feat`, `fix`, `refactor`, `test`, `chore` or `docs`.
- **Title:** Conventional Commits, in lower case after the type (`feat: parse materials into chunks`). It becomes the commit on `main`.
- **Body:** write it with the Write tool into your scratchpad and pass it with `--body-file`, also for `gh pr edit`. Multi-line `--body` strings break on shell quoting.
- **Opening:** a long run pushes as it goes and opens the PR once, when done, with `tools/build/ready.sh`; there is no draft, with one exception: a build whose checks stay red after the finish job and one CI-fix round opens `--draft`, without auto-merge, labelled `maintainer`, with a comment naming the red check and the last 30 lines of its output. The maintainer decides what happens to it.
- **Size:** about 600 changed lines, deletions aside. A change that needs more becomes several PRs, each working on its own.

## Body

The maintainer reads it in two minutes. Leave out any heading that would be empty.

1. **Summary**, without a heading, at most five lines: why the change exists, what is different now, and any choice the maintainer might want otherwise.
2. `## Screenshots`: for anything visible, the changed pages, on a phone too when the layout changed.
3. `## Try it`: at most three browser steps on the PR's preview, each with what they should see. Start from the issue's `Try it` as it turned out. When the change shows nothing in the app, write "Nothing to see in the app".
4. `## Deploying needs`: migrations (list them with `git diff --name-only origin/main...HEAD -- supabase/migrations`), environment variables and provider settings.
5. `## Open`: one line each for a review finding left unfixed, something not verified and why, and `Filed: #n` for each inbox issue the work produced.
6. `Closes #<n>` for every issue the PR resolves. Issues close when the PR merges, so leave them open. An observation the PR fixes stays out of `Closes`: comment `Fix in #<pr>` on it, where `/analyze` finds it.

## Screenshots

`gh` cannot upload images, so they travel through git: commit the PNGs under `screenshots/`, delete them in the next commit, and link the first commit: `![Plan](https://github.com/florianportscher/project-mastery/blob/<commit>/screenshots/plan.png?raw=true)`. The squash merge leaves them out of `main`. The repo is public: take them of the local test data, never of staging.

## Migrations

Migrations apply themselves ([ADR 0030](../adr/0030-migrations-from-github-actions.md)): "Migrate staging" runs on the ready PR. Production changes only when the maintainer merges the release-please PR: "Migrate production", then "Deploy production", run behind the `database-production` approval, and nothing deploys if the migration fails. So a migration must stay backward compatible for one release cycle: no dropping or renaming a column or table the previous release reads. A PR that changes `.github/workflows/migrate.yml`, `migrate-staging.sh` or `release-please.yml` says so under `## Deploying needs`.

## Release app

`release-please.yml` opens the release PR with a GitHub App token, so the PR's CI runs. Setup, by the maintainer: create a GitHub App with repository permissions contents, pull requests and issues set to read and write, install it on this repo, and add its ID and a generated private key as the repo secrets `RELEASE_APP_ID` and `RELEASE_APP_PRIVATE_KEY`. Until both exist, the release job fails on every push to `main`.
