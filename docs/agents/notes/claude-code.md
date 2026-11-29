# Claude Code sessions as shift jobs

Verified 2026-11-29 on Claude Code 2.1.332, for `tools/shift/session.sh` (#488).

- `claude -p` ends before its background agents finish, so a skill that starts `builder`s in the background loses them. Use `claude --bg` instead: it prints `backgrounded · <id>` and returns.
- `claude agents --json --all` lists background sessions with `id` (the short id), `sessionId`, `kind: "background"`, `status` (`busy` or `idle`) and `state` (`working`, `blocked`, `done`, `failed`, …). A session stays `busy` while its background agents run and turns `idle` with `state: "done"` when its turn is over.
- `claude logs <id>` is raw terminal output. The last message is in the transcript, `~/.claude/projects/<cwd with / and . as ->/<sessionId>.jsonl`: the last `assistant` line that is not `isSidechain`.
- Without `--permission-mode`, a `--bg` session takes `permissions.defaultMode` of the settings, as `pnpm shift` does.
- The project's Stop hook (`pnpm check`) runs in a `--bg` session too.
- `claude rm <id>` removes a finished session from the list; its transcript stays.
