# Only the version on main is eligible. A missing tag must point to the version
# bump, even if a later commit triggers recovery. Fail closed on lookup errors.
set -euo pipefail
manifest=packages/orcanaut/package.json
version=$(node -p "require('./$manifest').version")
tag="@orcanaut/cli@$version"
echo "version=$version" >> "$GITHUB_OUTPUT"
unpublished=false
repair=false
source=$(git ls-remote --tags origin "refs/tags/$tag" | cut -f1)
if [ -n "$source" ]; then
  if ! gh release view "$tag" >/dev/null 2>&1; then
    repair=true
  fi
else
  source=$(git log --first-parent -1 -S "\"version\": \"$version\"" --format=%H -- "$manifest")
  test -n "$source"
  if out=$(npm view "$tag" version 2>&1); then
    test "$out" = "$version"
    repair=true
  elif grep -q E404 <<< "$out"; then
    unpublished=true
  else
    echo "$out"; exit 1
  fi
fi
if [ "$repair" = true ] || [ "$unpublished" = true ]; then
  git merge-base --is-ancestor "$source" HEAD
  for ref in "$source" origin/main; do
    test "$(git show "$ref:$manifest" | node -p "JSON.parse(require('fs').readFileSync(0)).version")" = "$version"
  done
fi
echo "source=$source" >> "$GITHUB_OUTPUT"
echo "repair=$repair" >> "$GITHUB_OUTPUT"
echo "unpublished=$unpublished" >> "$GITHUB_OUTPUT"
