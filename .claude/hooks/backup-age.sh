#!/usr/bin/env bash
# SessionStart: say so when the daily staging backup (ADR 0035) has stopped,
# because nobody looks at a timer. Silent on a machine without backups.
set -uo pipefail
root="${STAGING_BACKUP_DIR:-$HOME/project-mastery-backups}"
[[ -d "$root" ]] || exit 0

newest=$(find "$root" -mindepth 1 -maxdepth 1 -type d -name '20*Z' -mtime -2 -print -quit)
[[ -n "$newest" ]] && exit 0
echo "The last backup of staging is more than two days old. Tell the maintainer, and find the cause with: journalctl --user -u project-mastery-staging-backup -n 30"
