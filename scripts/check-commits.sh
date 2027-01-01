#!/bin/bash
# Checks the messages of the commits that are new in a push. Needs BEFORE, what the branch was before it.
set -euo pipefail

new=(HEAD)
# All zeros for a new branch, and no longer there after some forced pushes
if git cat-file -e "${BEFORE:-none}^{commit}" 2>/dev/null; then new+=("^$BEFORE"); fi
# What's come from these was checked when it was pushed there
for branch in main develop; do
    if [ "${GITHUB_REF_NAME:-}" != "$branch" ] && git cat-file -e "origin/$branch" 2>/dev/null; then
        new+=("^origin/$branch")
    fi
done

failed=0
for commit in $(git rev-list --reverse "${new[@]}"); do
    git log -1 --format="Checking %h %s" "$commit"
    git log -1 --format=%B "$commit" | npx commitlint || failed=1
done
exit "$failed"
