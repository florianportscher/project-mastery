#!/usr/bin/env bash
# Hands a built branch to the maintainer, from the worktree:
#
#   tools/build/ready.sh <pr> <body-file>
#
# Pushes the branch, sets the PR body, marks the PR ready, arms auto-merge
# (the maintainer's approval is the merge) and then watches the checks until
# they finish. Run it in the background: the watch ends with the checks.
#
# CodeQL's check stays green when it opens a medium alert, so the open
# code-scanning alerts on the PR are listed after the checks and fail the run
# like a red check (the maintainer caught three, docs/retros/2026-12-07.md).
set -euo pipefail

pr=$1
body=$2

git push --quiet origin HEAD
gh pr edit "$pr" --body-file "$body"
gh pr ready "$pr"
gh pr merge "$pr" --auto --squash
echo "PR #$pr is ready, auto-merge is armed. Watching the checks."
gh pr checks "$pr" --watch

alerts=$(gh api "repos/{owner}/{repo}/code-scanning/alerts?ref=refs/pull/$pr/merge&state=open&per_page=100" \
  --jq '.[] | "#\(.number) \(.rule.id) \(.most_recent_instance.location.path):\(.most_recent_instance.location.start_line): \(.most_recent_instance.message.text)"')
if [[ -n "$alerts" ]]; then
  echo "Open code-scanning alerts on PR #$pr (fix each one; one you judge a false positive stays open for the maintainer, with your reason in a PR comment):" >&2
  echo "$alerts" >&2
  exit 1
fi
