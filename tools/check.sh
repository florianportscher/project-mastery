#!/usr/bin/env bash
# `pnpm check`: runs the checks in parallel and prints the output of the
# failed ones. The Stop hook runs it too.
# Knip runs last, not beside the typecheck: both load next.config.ts, which
# writes the compiled workflows into the source tree.
set -uo pipefail
cd "$(dirname "$0")/.."

logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT
failed=0

# A passing check is silent; a failed one prints its name and output.
report() {
  (($2 == 0)) && return
  printf '\n--- %s failed\n' "$1"
  cat "$logs/$1"
  failed=1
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
exit "$failed"
