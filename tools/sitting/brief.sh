#!/usr/bin/env bash
# The briefing /sitting opens with: Goal, Your turn, Since the last sitting,
# Due and Inbox, in about 40 lines, from GitHub, staging and origin/main.
#
#   tools/sitting/brief.sh [--dry]
#
# It keeps one GitHub milestone per Now item of ROADMAP.md and records the
# time in .git/sitting-last, where the next briefing's "Since" starts. --dry
# prints the milestone changes instead of making them and records nothing.
# The code is tools/agent/brief.ts (`pnpm -s agent brief`).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
exec node_modules/.bin/tsx --env-file-if-exists=.env.local tools/agent/cli.ts brief "$@"
