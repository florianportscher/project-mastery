#!/usr/bin/env bash
# Runs one shift job as its own Claude Code session on the given model, waits
# until it is done and prints its last message:
#
#   tools/shift/session.sh <model> "<prompt>"
#
# /build starts it with Bash in the background and waits for its notification.
# The code is tools/shift/session.ts.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
exec node_modules/.bin/tsx tools/shift/session.ts "$@"
