#!/bin/sh
# Runs a command in Playwright's own Docker image, on GitHub's Linux computers. WebKit needs a lot that they don't have, and
# Ubuntu's servers can take half an hour to send it. The image has all of it, and the browsers.
set -eu
version=$(node -p 'require("@playwright/test/package.json").version')
# The tests in Stash start containers of their own, which are given folders by where they are out here
exec docker run --rm --init --ipc=host --network=host --env CI --env PICTURES \
  --volume /var/run/docker.sock:/var/run/docker.sock --volume "$(command -v docker):/usr/local/bin/docker:ro" \
  --volume /tmp:/tmp --volume "$PWD:$PWD" --workdir "$PWD" \
  "mcr.microsoft.com/playwright:v$version-noble" "$@"
