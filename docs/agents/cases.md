# Cases

A case keeps one map build or Chat from staging with everything needed to understand it and to replay its model calls later ([ADR 0035](../adr/0035-case-archive.md)). Cases live in the private repo `project-mastery-cases`, never in this one: they hold real course Materials.

## Commands

- `pnpm archive course <courseId> [--note "…"]`: archives the Course's current map build on staging, commits it to the cases repo's `main` and pushes. It prints the case id and the bundle's files with their sizes.
- `pnpm archive chat <chatId> [--note "…"]`: the same for a Chat on staging. `run.json.gz` is `{ chat, messages, snapshot, chunks }`: the Chat row, its messages with each reply's `tutor_context`, its Course's build snapshot and every chunk's id and Markdown (older Chat cases have no `chunks`). `calls.jsonl.gz` holds every call of the Chat's Langfuse session (`sessionId` = the Chat id). The manifest has `chat: { id, mapRebuiltAfterFirstMessage }`; `true` means the Course's map was rebuilt after the Chat's first message, so the snapshot is not the map the Chat saw. The Course's Materials are copied as for a map case.
- `pnpm archive runs`: archives each Chat of the maintainer's staging account whose Study session has closed, and each finished map build of their Courses, that has no case yet (one case per closed session or finished build). Then it adds the note of each `developer_flags` row (**Send to developer**) to the case of its run and sets the row's `case_id` through `staging-write`. The account is `STAGING_MAINTAINER_EMAIL` in `.env.local`; without it the command says so and archives nothing. A flag on an open Chat waits until its session closes, and a flag on a build that was rebuilt since has no case and waits. A flag whose Course is deleted is reported as lost and stays unmarked. A Chat case's manifest holds the session's `rating` and `ratingNote`; `analyzedAt` stays null until `/analyze` reads the case and runs `pnpm -s case analyzed <caseId>`. `/sitting` step 0 and `/analyze` step 1 run it.
- `pnpm -s agent staging-reset-map <courseId>` archives the build the same way first, with the note `before staging-reset-map`, when the Course has any map rows, and deletes nothing when the archive fails or a build started meanwhile.

`archive runs` also writes `case_id` to staging.

The archive reads staging (`.env.local`'s `STAGING_*` variables) and Langfuse (`LANGFUSE_*`), and makes no model calls. It refuses to write unless the cases repo's `origin` is private (`gh repo view`) and both folders below lie outside this repo.

## Staging address

`.github/workflows/staging-branch.yml` pushes every `main` commit to the branch `staging`. Vercel builds it as a Preview on the staging project (`vercel.json` keeps `main`'s own deployment off), so the branch alias of `staging` is one fixed address that always runs the newest `main`. The alias is read from the first deployment of the branch: Vercel's dashboard lists it under the deployment's domains. Previews sit behind Vercel's login, which the maintainer's browser passes. `pnpm -s agent login staging` passes it with the Protection Bypass for Automation secret (`VERCEL_PROTECTION_BYPASS`) and signs in as the agent's own Student at `STAGING_APP_URL`, the branch alias, for agent test runs ([ADR 0036](../adr/0036-agent-test-runs-on-staging.md)).

## Folders

- `MASTERY_CASES_DIR`, default `~/project-mastery-cases`: a clone of the private cases repo. Each case is `cases/<case id>/`.
- `MASTERY_MATERIALS_DIR`, default `~/mastery-materials`: each Material's file as `<sha256>.<ext>`, copied from staging storage once. It is in neither repo.

## Bundle

The case id is `<date>-<map|chat>-<n>`: the UTC day of the archive and a count per day and kind.

- `manifest.json`: `caseId`, `kind`, `note`, `archivedAt`, the Course's id and name, `shape.materials` (each Material's id, sha256, media type as `kind`, pages, language), `run` (UTC start and end of the build; a Chat's case runs from its first to its last message, null without messages), the distinct `appCommits` and `models` of the calls (each call's requested model id, as `pnpm replay --model` accepts, else its `model`), their `cost` in dollars, `calls` (`archived`, and `missing`: units the build extracted whose call Langfuse no longer has, such as after its 30 days) and `observations`, an empty list for the observation issues that cite the case.
- `run.json.gz`: `{ snapshot, chunks }`, the `course_build_snapshot` that `agent inspect` reads (the check report is its `build.checkReport`) and every chunk's id and Markdown.
- `calls.jsonl.gz`: one model call per line, oldest first: the parse calls of the Course's Materials and the calls of its current build, from its start to its end (to the archive while it runs), outside any Chat session. Each has `id`, `traceName`, `model`, `startTime`, `endTime`, `level`, `statusMessage`, `metadata` (with `appCommit`), `usage`, `cost`, `input` and `output`. A page image in an input is `{ type, material: <sha256>, page }`.

Read one with `gunzip -c calls.jsonl.gz | head -1`.

## Reading a case

`pnpm -s case list` lists the cases with their rating, note and the observations they cite. `pnpm -s case show <caseId>` prints a Chat's transcript, each reply with its time (UTC), its Questions in full and the ids of the model calls that made it, or a map build as `agent inspect` prints it (`show <caseId> <section>` for one section, `calls` for the call list). `pnpm -s case call <caseId> <callId>` prints one call's messages and answer, the system prompt by length only. `/analyze` turns cases into observations.

- `pnpm -s case scan <caseId>…` puts Chat cases side by side, one column each: app commit and model, minutes, Student messages by kind, replies that ended on text after a tool step or used all 5 steps, refused tool calls, Questions made in a reply's first and in a later step, parts and their verdicts, tokens and cost. Below the table, the call ids behind the counts that point at a problem.
- `pnpm -s case trace <caseId>` prints a Chat's model calls in order, grouped into replies and their steps, for a human reading the prompts. Each chat-reply call resends the system prompt and the whole history, so Langfuse's session view repeats the conversation once per call; the trace prints the system prompt once and, per call, only the messages added since the call before (the Student's message with its tutor context, the last step's tool results) and its answer. It names the earlier messages that are sent differently now: a Student message without its tutor context, a tool result replaced by its step summary. `--html` prints the same as one self-contained page (`> trace.html`): a reply index, colour per role, the system prompt, tool definitions, tutor context and long tool results folded, and the cost: totals, a bar per reply and per call, and each call's cost split into its parts (system prompt, tool definitions, repeated history, tutor context, Student message, tool results, answer, reasoning). The billed input and output cost per call are exact; the split into parts is an estimate (`case-trace-cost.ts`): input by character share with cached tokens counted from the front of the prompt, reasoning as the output the visible answer does not account for, unless the call recorded `output_reasoning_tokens`.
- `pnpm -s case cards <caseId>` prints each Question of a Chat as the Student saw it, with the Markdown of the slides behind it under **Sources**. It never prints Student answers, grades, notes, KC names or the tutor context, so an agent can answer it blind. A case archived without chunks reads them from staging, read-only, and says so in its header.

## Citing a case

An observation issue names the case id and the call ids that show the problem in its **Seen on** line ([issue-tracker.md](issue-tracker.md)), for example `slides, finance; case 2026-11-23-map-1, calls 7725afb9…, 77ee2161…`. `pnpm -s case cite <caseId> <issue>…` records the issues in the case's `observations` and pushes the cases repo.

## Replaying calls

`pnpm replay <caseId> <callId>… [--prompt current|archived] [--model <id>]` sends archived calls again, one after another, on the model they ran on (`--model` picks another) and prints for each the archived and the new answer with a line comparing them (text length, tool calls, the length of each list in a JSON answer, such as `kcs 7 → 4`) and its cost. It needs `ALLOW_LIVE_AI=1` ([live-ai.md](live-ai.md)), and spends Gateway credit on Muse: about a cent per call. With `AI_PROVIDER=mock` it checks the plumbing for free.

- **What it covers:** the build's text calls (`extract-chapter`, `extract-exercises`, `group-exercises`, `check-prerequisites`, `topic-tree`) and `chat-reply` steps. Page reads send page images and are refused.
- **`--prompt current`** (the default): a build call is made by this checkout's prompt builder from the data it sent then (`MAP_CALL_REPLAYS` in the knowledge-map feature), so a changed prompt, schema or way of writing the data shows; a change to which data is offered does not. A Chat step gets this checkout's tutor instructions with the messages, tutor context and tools as archived, so a changed tool description or context does not show. The header says whether the instructions changed since the archive: if not, the replay shows only the model's variance.
- **`--prompt archived`** keeps the system prompt the call had: run it to see how much an answer varies on its own before reading a difference as a prompt's effect.
- **Request variants:** `pnpm case call <caseId> <callId> --request` prints a chat-reply call's system prompt, messages and tools as archived, as JSON. Edit a copy (cut the history, change the instructions, a tool's schema), then `pnpm replay <caseId> <callId> --request <file> [--label <text>]` sends it in place of the archived request: one call, the file's own system prompt (`--prompt` does not apply). The record carries the label, and the file is kept gzipped beside it as `<time>.request.json.gz`.
- **Kept:** every live replay is written to `cases/<caseId>/replays/<time>.json` with the model, the prompt mode, the checkout's commit (`-dirty` with uncommitted changes) and the answer, and pushed. Mock replays are not kept.
