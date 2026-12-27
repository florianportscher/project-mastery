#!/usr/bin/env bash
# Stop: run the full `pnpm check` before the agent finishes a turn that left
# uncommitted changes. On failure, exit 2 keeps the agent working with the
# errors as feedback. Committed work is checked by CI.
set -uo pipefail
input=$(cat)
source "$(dirname "$0")/env.sh"

root=$(checkout_root "$(jq -r '.cwd // empty' <<<"$input")") ||
  root=$(checkout_root "$CLAUDE_PROJECT_DIR") || exit 0
cd "$root" || exit 0
[[ -d node_modules && -n $(git status --porcelain) ]] || exit 0

# A hash of the changes last seen green, so a turn that only talks is free.
stamp=$(git rev-parse --path-format=absolute --git-path claude-checked-state)
state=$({
  git status --porcelain=v1 -uall
  git diff HEAD
  git ls-files -z --others --exclude-standard | xargs -0r git hash-object --
} | git hash-object --stdin)
[[ "$state" == "$(cat "$stamp" 2>/dev/null)" ]] && exit 0

if ! out=$(pnpm check 2>&1); then
  # Already blocked once this turn: let the agent stop (it may need to ask
  # something) instead of looping, but say that checks are red.
  if [[ $(jq -r '.stop_hook_active // false' <<<"$input") == true ]]; then
    echo '{"systemMessage": "pnpm check is still failing."}'
    exit 0
  fi
  printf 'pnpm check failed in %s. Fix the errors below before finishing:\n%s\n' "$root" "$out" >&2
  exit 2
fi
echo "$state" >"$stamp"
