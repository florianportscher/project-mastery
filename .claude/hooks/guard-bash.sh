#!/usr/bin/env bash
# PreToolUse (Bash): refuse the two things that cannot be taken back, throwing
# away uncommitted work and publishing text of a real Material (exit 2 refuses
# the call and tells the model why).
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

git='git(\s+-C\s+\S+)?\s+'
discard="$git(reset\s+(\S+\s+)*--hard|clean\s+(\S+\s+)*-[a-zA-Z]*f|checkout\s+(\S+\s+)*(-f|--force|\.)(\s|$)|restore\s+(\S+\s+)*\.(\s|$))"
if runs "$discard" && ! allowed ALLOW_DISCARD "$discard"; then
  echo "This git command discards uncommitted work. Commit first, or discard single files by name. Prefix ALLOW_DISCARD=1 only if the user allowed it." >&2
  exit 2
fi

# GitHub text is public: a `gh` command that creates or edits an issue, PR or
# comment is refused when its text, inline or from a body file, quotes 8 or more
# words of a real Material (#382). No ALLOW_ escape: rewrite the line.
if runs 'gh\s+((issue|pr)\s+(create|edit|comment)|api\s)' &&
  { ! runs 'gh\s+api\s' || grep -qE '\s(-f|-F|--field|--raw-field|--input)(\s|=)' <<<"$cmd"; }; then
  files=$(grep -oE '(--body-file|--input|-F)[ =]+['"'"'"]?[^ '"'"'";&|]+|=@['"'"'"]?[^ '"'"'";&|]+' <<<"$cmd" |
    if runs 'gh\s+api\s'; then
      # In `gh api`, `-F key=value` is a plain field, not a file. A value the
      # guard cannot see (quoted or a variable) stays refused, except for an id.
      grep -vE '^-F[ =]+['"'"'"]?([^ =@/]+=[^@$]|[a-z_]*_id=[$])'
    else cat; fi |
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
    echo "The leak guard cannot read a body file of this gh command: $(grep -m1 '^UNREADABLE: ' <<<"$text" | cut -d' ' -f2-). Write it first, and pass its literal path: the guard does not expand shell variables." >&2
    exit 2
  fi
  if ! reason=$(pnpm -s leak-guard check-text <<<"$text" 2>&1); then
    echo "$reason" >&2
    exit 2
  fi
fi

exit 0
