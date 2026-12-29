#!/usr/bin/env bash
# Opens or updates the pull request with a new copy of the API's contract (.github/workflows/openapi-sync.yml).
# Does nothing when the copy did not change. Needs GH_TOKEN with contents and pull requests write.
set -euo pipefail
file=site/public/openapi/orcanaut-api.yaml
branch=openapi-sync
title="docs: sync the API reference"

if git diff --quiet -- "$file"; then
  echo "The copy is what the API serves: no pull request."
  exit 0
fi
if [ -z "${GH_TOKEN:-}" ]; then
  echo "::error::The copy is old and there is no RELEASE_PR_TOKEN. Run npm run openapi:sync in site/ and open the pull request by hand."
  exit 1
fi
gh auth setup-git
git switch -q -C "$branch"
git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
  commit -q -m "$title" -- "$file"
git push -q --force origin "$branch"
if [ -z "$(gh pr list --head "$branch" --base main --state open --json number --jq '.[].number')" ]; then
  gh pr create --head "$branch" --base main --title "$title" \
    --body "The API serves a newer contract than the copy in the docs. Written by \`npm run openapi:sync\`, no change by hand. Merging it publishes the docs."
fi
