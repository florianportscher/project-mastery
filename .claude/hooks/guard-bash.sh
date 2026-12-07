#!/usr/bin/env bash
# PreToolUse (Bash): block commands that destroy work or spend what parallel
# agents and the user share (exit 2 refuses the call and tells the model why).
# An agent may prefix the ALLOW_ variable named in a message only when the user
# or its prompt explicitly allowed that command, so every exception is visible
# in the transcript.
set -uo pipefail

input=$(cat)
cmd=$(jq -r '.tool_input.command // empty' <<<"$input")
cwd=$(jq -r '.cwd // empty' <<<"$input")

# Where a command starts: the beginning of a line or after ; & | ( (but not
# a grep alternation's \|), then any VAR=value assignments. Text inside
# arguments, such as a grep pattern, does not match.
boundary='(^|[;&(]|(^|[^\\])\|)\s*'
runs() { grep -qE "$boundary(\S+=\S*\s+)*($1)" <<<"$cmd"; }
allowed() { grep -qE "$boundary(\S+=\S*\s+)*$1=1\s+(\S+=\S*\s+)*($2)" <<<"$cmd"; }
guard() {
  local var=$1 pattern=$2 message=$3
  if runs "$pattern" && ! allowed "$var" "$pattern"; then
    echo "$message Prefix $var=1 only if the user or your prompt allowed it." >&2
    exit 2
  fi
}

git='git(\s+-C\s+\S+)?\s+'
guard ALLOW_DISCARD \
  "$git(reset\s+(\S+\s+)*--hard|clean\s+(\S+\s+)*-[a-zA-Z]*f|checkout\s+(--\s+)?\.(\s|$)|restore\s+(-(-worktree|W)\s+)?\.(\s|$))" \
  "This git command discards uncommitted work. Commit first, or discard single files by name."

guard ALLOW_DB_RESET \
  'pnpm\s+(-s\s+)?(run\s+)?db:reset|(pnpm\s+exec\s+|npx\s+)?supabase\s+db\s+reset|pnpm\s+(-s\s+)?agent\s+reset' \
  "Parallel agents share the local Supabase database, so a reset wipes their data too. Apply new migrations with 'pnpm exec supabase migration up --local --include-all'."

guard ALLOW_LIVE_AI \
  'pnpm\s+(-s\s+)?(run\s+)?smoke(:\S+)?\b|pnpm\s+(-s\s+)?(run\s+)?replay\b|pnpm\s+(-s\s+)?(run\s+)?(tutor|brief)-eval\s+say\b|(pnpm\s+exec\s+)?tsx\s+.*evals/smoke\S*\.ts|curl\s+.*(generativelanguage\.googleapis\.com|ai-gateway\.vercel\.sh)' \
  "Smoke checks and direct model calls spend the user's AI Gateway credit. Test with AI_PROVIDER=mock; what live calls are allowed is in docs/agents/live-ai.md."

# Agent worktrees only: patch scripts get around Claude Code's worktree guard,
# so Python writes are refused. Shell writes (sed -i, perl -i, cat >, tee) are
# fine when every absolute path they name is in this worktree or /tmp/; lint
# runs on them at commit (lint-staged) and in the Stop hook's check. An -i
# option counts only within the sed or perl command, so `sed -n 1p f; grep -i x
# f` reads. (Refusing every shell write cost about 100 turns in 12 build
# shifts, see docs/retros/2026-11-29.md.)
if [[ "$cwd" == */.claude/worktrees/* ]]; then
  guard ALLOW_SHELL_WRITE \
    'python3?\s+(-\s*)?<<|python3?\s+\S+\.py\b' \
    "Python patch scripts can write outside the worktree. Use sed -i, perl -i or cat > on paths in this worktree, or the Edit tool."
  root=$(sed -E 's#(/\.claude/worktrees/[^/]+).*#\1#' <<<"$cwd")
  arg='[^;&|[:space:]]+\s+'
  write="cat\s+([^|;&]*\s)?>>?\s*[^&[:space:]]|tee\s|sed\s+($arg)*-[a-zA-Z]*i|perl\s+($arg)*-[a-zA-Z]*i"
  # A token counts as a path only when its first segment exists (/home, /etc),
  # so sed regexes (/^-/d), JSDoc (/**) and `..` in text or imports pass; a
  # path is normalised before the check. (Every one of 47 refusals of the
  # looser check in seven runs was a false positive: docs/retros/2026-12-07.md.)
  if runs "$write" && ! allowed ALLOW_SHELL_WRITE "$write"; then
    outside=""
    while IFS= read -r token; do
      first=${token#/}
      first=${first%%/*}
      [[ -n "$first" && -e "/$first" ]] || continue
      path=$(realpath -m -- "$token")
      if ! grep -qE "^(/tmp(/|$)|/dev/null$|${root}(/|$))" <<<"$path"; then
        outside=$token
        break
      fi
    done < <(grep -oE '(^|[[:space:]=>"'"'"'])/[^[:space:];&|"'"'"']+' <<<"$cmd" | sed -E 's#^[[:space:]=>"'"'"']##')
    if [[ -n "$outside" ]]; then
      echo "This shell write names a path outside the worktree ($root): $outside. Write only inside it or under /tmp/. Prefix ALLOW_SHELL_WRITE=1 only if the user or your prompt allowed it." >&2
      exit 2
    fi
  fi
fi

# GitHub text is public: a `gh` command that creates or edits an issue, PR or
# comment is refused when its text, inline or from a body file, quotes 8 or more
# words of a real Material (#382). No ALLOW_ escape: rewrite the line.
if runs 'gh\s+((issue|pr)\s+(create|edit|comment)|api\s)' &&
  { ! runs 'gh\s+api\s' || grep -qE '\s(-f|-F|--field|--raw-field|--input)(\s|=)' <<<"$cmd"; }; then
  files=$(grep -oE '(--body-file|--input|-F)[ =]+['"'"'"]?[^ '"'"'";&|]+|=@['"'"'"]?[^ '"'"'";&|]+' <<<"$cmd" |
    sed -E "s/^(--body-file|--input|-F)[ =]+//; s/^.*=@//; s/^['\"]//")
  if [[ -n "$cwd" && -d "$cwd" ]]; then cd "$cwd" || true; fi
  text=$(
    printf '%s\n' "$cmd"
    while IFS= read -r file; do
      [[ -z "$file" || "$file" == -* ]] && continue
      cat "$file" 2>/dev/null || echo "UNREADABLE: $file"
    done <<<"$files"
  )
  if grep -q '^UNREADABLE: ' <<<"$text"; then
    echo "The leak guard cannot read a body file of this gh command: $(grep -m1 '^UNREADABLE: ' <<<"$text" | cut -d' ' -f2-). Write it first, or fix the path." >&2
    exit 2
  fi
  if ! reason=$(pnpm -s leak-guard check-text <<<"$text" 2>&1); then
    echo "$reason" >&2
    exit 2
  fi
fi

exit 0
