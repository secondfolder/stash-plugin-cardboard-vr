#!/bin/bash
# Has secondfolder/stash-plugins rebuild its site, which then offers the release that's just been published.
# Needs CI_GITHUB_TOKEN, a token that can write to that repo's contents.
set -euo pipefail

repo=secondfolder/stash-plugins
if [ -z "${CI_GITHUB_TOKEN:-}" ]; then
    # The release is already out, so failing here wouldn't help
    echo "::warning::No CI_GITHUB_TOKEN secret, so $repo wasn't told. Run its deploy workflow by hand"
    exit 0
fi
GH_TOKEN="$CI_GITHUB_TOKEN" gh api "repos/$repo/dispatches" -f event_type=deploy
echo "Asked $repo to deploy"
