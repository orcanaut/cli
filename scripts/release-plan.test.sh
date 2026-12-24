set -euo pipefail
GITHUB_OUTPUT=$(mktemp)
export GITHUB_OUTPUT
trap 'rm -f "$GITHUB_OUTPUT"' EXIT
sha=$(git rev-parse HEAD)
version=$(node -p "require('./packages/orcanaut/package.json').version")
git() {
  case "$1" in
    ls-remote)
      if [ "$tagged" = error ]; then return 1; fi
      if [ "$tagged" = yes ]; then echo "$sha"; fi ;;
    log) if [ "$tagged" != no-commit ]; then echo "$sha"; fi ;;
    merge-base) test "${ancestor:-yes}" = yes ;;
    show)
      if [ -n "${mismatch:-}" ] && [ "${2%%:*}" = "$mismatch" ]; then
        echo '{"version":"0.0.0-stale"}'
      else
        cat packages/orcanaut/package.json
      fi ;;
    *) return 1 ;;
  esac
}
npm() {
  test "$1" = view || exit 1
  case "$registry" in
    present) echo "$version" ;;
    stale) echo "0.0.0-stale" ;;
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

# Sourcing inside an if condition suppresses errexit in the plan. Let its own
# set -e stop the subshell, then check both its status and what it exported.
reject() {
  tagged=$1 released=no registry=$2 ancestor=$3 mismatch=$4
  : > "$GITHUB_OUTPUT"
  set +e
  (source scripts/release-plan.sh)
  result=$?
  set -e
  if [ "$result" = 0 ] || grep -Eq '^(source|repair|unpublished)=' "$GITHUB_OUTPUT"; then
    echo "Expected release planning to stop for $*" >&2
    exit 1
  fi
}
reject no unavailable yes ""
reject error present yes ""
reject no-commit missing yes ""
reject no stale yes ""
reject yes present no ""
reject no missing no ""
reject no present yes "$sha"
reject yes present yes origin/main
