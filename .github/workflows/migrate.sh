#!/usr/bin/env bash
# Applies this checkout's supabase/migrations to a hosted database (ADR 0030).
# Usage: migrate.sh <db-url>, from the repository root of a throwaway checkout:
# it writes placeholder files into supabase/migrations.
set -euo pipefail

db_url="${1:?usage: migrate.sh <db-url>}"
summary="${GITHUB_STEP_SUMMARY:-/dev/null}"

# The CLI compares versions only: a version in the database's history without a
# local file fails the push. Staging can hold another PR's migrations, and both
# databases hold the ones the baseline replaced. An empty file stands in for
# each, and --include-all applies ours that are older than the newest one there.
supabase migration list --remote="$db_url" --output-format json > migration-list.json
jq -r '.migrations[] | select(.local == "") | .remote' migration-list.json | while read -r version; do
  : > "supabase/migrations/${version}_already_applied.sql"
done

status=0
supabase db push --remote="$db_url" --yes --include-all > push.log 2>&1 || status=$?
cat push.log
if [ "$status" -ne 0 ]; then
  echo "::error::supabase db push failed (exit $status), see the log above."
  { echo "Migrations failed with exit code $status:"; echo '```'; tail -n 20 push.log; echo '```'; } >> "$summary"
  exit "$status"
fi
{ echo "Migrations applied:"; grep -E '^Applying migration' push.log | sed 's/^/- /' || echo "- none (already up to date)"; } >> "$summary"
