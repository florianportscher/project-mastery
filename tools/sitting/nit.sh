#!/usr/bin/env bash
# Files an inbox issue and prints up to three open issues with similar titles.
#
#   pnpm nit "<title>" [--body-file <file>]
#
# The body is written for the maintainer: what happens, why it matters, where
# it came up, what the agent would do. When a similar issue is the same one,
# close the new issue as a duplicate with a link.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

title="${1:?usage: pnpm nit \"<title>\" [--body-file FILE]}"
shift
if [ "${1:-}" = "--body-file" ]; then
  file="${2:?--body-file needs a file}"
  url=$(gh issue create --label "status: triage" --title "$title" --body-file "$file")
else
  url=$(gh issue create --label "status: triage" --title "$title" --body "")
fi
echo "$url"

number="${url##*/}"
# Words of four letters or more, at most five, so the search stays loose.
words=$(printf '%s' "$title" | tr -cs '[:alnum:]' '\n' | awk 'length($0) >= 4' | head -5 | paste -sd' ' -)
if [ -n "$words" ]; then
  similar=$(gh issue list --state open --search "$words in:title" --limit 4 \
    --json number,title --jq ".[] | select(.number != $number) | \"#\(.number) \(.title)\"" | head -3)
  if [ -n "$similar" ]; then
    echo "Similar open issues (close #$number as a duplicate with a link if one is the same):"
    echo "$similar"
  fi
fi
