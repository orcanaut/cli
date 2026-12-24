set -euo pipefail
export GITHUB_OUTPUT=$(mktemp)
trap 'rm -f "$GITHUB_OUTPUT"' EXIT
sha=$(git rev-parse HEAD)
version=$(node -p "require('./packages/orcanaut/package.json').version")
git() {
  case "$1" in
    ls-remote) if [ "$tagged" = yes ]; then echo "$sha"; fi ;;
    log) echo "$sha" ;;
    merge-base) return 0 ;;
    show) cat packages/orcanaut/package.json ;;
    *) return 1 ;;
  esac
}
npm() {
  test "$1" = view || exit 1
  case "$registry" in
    present) echo "$version" ;;
    missing) echo E404; return 1 ;;
    *) echo unavailable; return 1 ;;
  esac
}
gh() { test "$released" = yes; }
check() {
  tagged=$1 released=$2 registry=$3
  : > "$GITHUB_OUTPUT"
  (source scripts/release-plan.sh)
  grep -qx "unpublished=$4" "$GITHUB_OUTPUT"
  grep -qx "repair=$5" "$GITHUB_OUTPUT"
  grep -qx "source=$sha" "$GITHUB_OUTPUT"
}
check no no missing true false
check no no present false true
check yes no present false true
check yes yes unavailable false false
tagged=no registry=unavailable
if (source scripts/release-plan.sh); then exit 1; fi
