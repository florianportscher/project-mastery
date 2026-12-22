#!/usr/bin/env bash
# The facts /sitting opens with, from GitHub: what merged since the last
# sitting, the decisions and the inbox that wait, and what is queued.
#
#   tools/sitting/brief.sh
#
# Each run records its time in .git/sitting-last, where the next one's "since"
# starts; the first run looks 7 days back. The PRs that wait are in waiting.sh.
set -euo pipefail

mark="$(git rev-parse --path-format=absolute --git-common-dir)/sitting-last"
since=$(cat "$mark" 2>/dev/null || date -u -d '7 days ago' +%Y-%m-%dT%H:%M:%SZ)
now=$(date -u +%Y-%m-%dT%H:%M:%SZ)

# Prints a heading and the open issues with a label, oldest first.
issues() {
  echo
  echo "$1"
  gh issue list --label "$2" --state open --limit 200 --json number,title \
    --jq 'sort_by(.number)[] | "  #\(.number) \(.title)"'
}

echo "MERGED SINCE $since"
gh pr list --state merged --search "merged:>$since" --limit 200 --json number,title,author \
  --jq 'map(select(.author.is_bot | not)) | sort_by(.number)[] | "  #\(.number) \(.title)"'
issues "DECISIONS (maintainer)" maintainer
issues "INBOX (status: triage)" "status: triage"
issues "QUEUED ISSUES (ready-for-agent)" ready-for-agent

echo "$now" >"$mark"
