#!/usr/bin/env bash
# Removes agent worktrees whose PRs are merged or closed, from the main checkout:
#
#   tools/build/cleanup.sh [--dry] [spec-issue ...]
#
# Without an issue it goes through every worktree under `.claude/worktrees/`;
# with issues, only `.claude/worktrees/build-<issue>`. For each it stops the
# processes running in the worktree (the dev server from `pnpm -s agent up` and
# any other process whose working directory is inside it), removes the worktree
# and deletes its branch. It lists and keeps a worktree that has uncommitted
# changes, that another session locks, or whose branch has an open PR. A clean
# worktree whose upstream is gone and that has no PR is removed too; one that was
# never pushed stays.
# Without issues it then deletes local branches with no worktree whose PR is
# merged or closed, and lists the ones with no PR or an open one in one line.
# `main`, the current branch and branches checked out in a worktree are never
# deleted. It prunes the remote branches GitHub deleted first, stale worktree
# records after, and fast-forwards `main` when it is checked out.
# `--dry` prints what it would remove and removes nothing.
set -euo pipefail

usage='usage: tools/build/cleanup.sh [--dry] [spec-issue ...]'
dry=0
if [[ "${1:-}" == --dry ]]; then
  dry=1
  shift
fi
main=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
if [[ "$(git rev-parse --show-toplevel)" != "$main" ]]; then
  echo "Run this in the main checkout, not in a worktree." >&2
  exit 1
fi

# Prints the PR of a branch as "STATE #n", or nothing when it has none.
pr_of() {
  gh pr list --head "$1" --state all --json number,state --jq '.[0] | select(.) | "\(.state) #\(.number)"'
}

# Prints why a worktree stays and returns 1, or removes it and returns 0.
cleanup() {
  local worktree=$1 branch state changes locked pid cwd
  local name=${worktree#"$main"/}
  [[ -d "$worktree" ]] || {
    echo "No worktree at $name." >&2
    return 1
  }

  branch=$(git -C "$worktree" branch --show-current)

  if [[ -z "$branch" ]]; then
    echo "Kept: $name has a detached HEAD." >&2
    return 1
  fi
  # A failed lookup (auth, rate limit, offline) must keep the worktree: only an
  # empty, successful one means there is no PR.
  state=$(pr_of "$branch") || {
    echo "Kept: the PR lookup for $branch failed." >&2
    return 1
  }
  case "$state" in
    "")
      if [[ "$(git -C "$worktree" for-each-ref --format='%(upstream:track)' "refs/heads/$branch")" != "[gone]" ]]; then
        echo "Kept: no PR for $branch." >&2
        return 1
      fi
      state="upstream gone, no PR"
      ;;
    OPEN*)
      echo "Kept: the PR of $branch is still open (${state#OPEN })." >&2
      return 1
      ;;
  esac
  changes=$(git -C "$worktree" status --porcelain)
  if [[ -n "$changes" ]]; then
    echo "Kept: $name has uncommitted changes:" >&2
    echo "$changes" >&2
    return 1
  fi

  # Another session holds it: `git worktree remove` would fail with a `fatal:`
  # line, and killing its processes would hurt that session.
  locked=$(git worktree list --porcelain | awk -v w="$worktree" '$1 == "worktree" { in_w = ($2 == w) } in_w && $1 == "locked" { print "locked"; exit }')
  if [[ -n "$locked" ]]; then
    echo "Kept: $name is locked by another session." >&2
    return 1
  fi

  if ((dry)); then
    echo "Would remove $name and $branch (${state#* })."
    return 0
  fi

  # Finds processes by their working directory, not by name: `pkill -f` would
  # also match the shell running this script.
  if [[ -d "$worktree/node_modules" ]]; then
    (cd "$worktree" && pnpm -s agent down >/dev/null 2>&1) || true
  fi
  for pid in $(ls /proc 2>/dev/null | grep -E '^[0-9]+$'); do
    [[ "$pid" == "$$" || "$pid" == "$PPID" ]] && continue
    cwd=$(readlink "/proc/$pid/cwd" 2>/dev/null) || continue
    [[ "$cwd" == "$worktree" || "$cwd" == "$worktree"/* ]] && kill "$pid" 2>/dev/null || true
  done

  # --force: the linked .env.local and node_modules are untracked files.
  git worktree remove --force "$worktree" || return 1
  # -D: a squash merge leaves the branch unmerged in git's eyes.
  git branch -D --quiet "$branch" || return 1
  echo "Removed $name and $branch (${state#* })."
}

# Deletes local branches with no worktree whose PR is merged or closed.
prune_branches() {
  local branch state checked_out kept=()
  checked_out=$(git worktree list --porcelain | sed -n 's|^branch refs/heads/||p')
  for branch in $(git for-each-ref --format='%(refname:short)' refs/heads); do
    [[ "$branch" == main ]] && continue
    grep -qxF -- "$branch" <<<"$checked_out" && continue
    state=$(pr_of "$branch") || state=""
    case "$state" in
      "" | OPEN*) kept+=("$branch") ;;
      *)
        if ((dry)); then
          echo "Would delete branch $branch (PR ${state#* })."
        else
          # -D: a squash merge leaves the branch unmerged in git's eyes.
          git branch -D --quiet "$branch" && echo "Deleted branch $branch (PR ${state#* })."
        fi
        ;;
    esac
  done
  if ((${#kept[@]})); then
    echo "Kept branches with no PR or an open one: ${kept[*]}"
  fi
}

# First, so that a worktree's upstream shows as gone.
git fetch --prune --quiet
status=0
if [[ $# -gt 0 ]]; then
  for issue in "$@"; do
    [[ "$issue" =~ ^[0-9]+$ ]] || {
      echo "$usage (got '$issue')" >&2
      exit 1
    }
  done
  # A named issue that stays is an error; in a sweep over all it is the rule.
  for issue in "$@"; do
    cleanup "$main/.claude/worktrees/build-$issue" || status=1
  done
else
  for worktree in "$main"/.claude/worktrees/*/; do
    [[ -d "$worktree" ]] || continue
    cleanup "${worktree%/}" || true
  done
fi

((dry)) || git worktree prune
[[ $# -gt 0 ]] || prune_branches
if ((dry)); then
  exit "$status"
fi
if [[ "$(git branch --show-current)" == main ]]; then
  git pull --ff-only --quiet && echo "main is at $(git log -1 --format='%h %s')."
fi
exit "$status"
