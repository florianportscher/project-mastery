#!/usr/bin/env bash
# `pnpm check`: runs the checks in parallel, prints one line per check, then
# the output of the failed ones. The Stop hook runs it too.
# Knip runs last, not beside the typecheck: both load next.config.ts, which
# writes the compiled workflows into the source tree.
set -uo pipefail
cd "$(dirname "$0")/.."

logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT
failed=()

report() {
  if (($2 == 0)); then
    echo "ok      $1"
  else
    echo "FAILED  $1"
    failed+=("$1")
  fi
}

parallel=(lint typecheck format:check test:run)
pids=()
for check in "${parallel[@]}"; do
  pnpm -s "$check" >"$logs/$check" 2>&1 &
  pids+=($!)
done
for i in "${!parallel[@]}"; do
  wait "${pids[$i]}"
  report "${parallel[$i]}" $?
done
pnpm exec knip --no-progress >"$logs/knip" 2>&1
report knip $?

((${#failed[@]} == 0)) && exit 0
for check in "${failed[@]}"; do
  printf '\n--- %s (last 60 lines)\n' "$check"
  tail -n 60 "$logs/$check"
done
exit 1
