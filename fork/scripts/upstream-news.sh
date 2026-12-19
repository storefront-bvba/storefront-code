#!/bin/bash
# What upstream T3 Code added since we last looked, for the storefront-upstream-news skill. Reads
# refs only: no merge, guards or builds. The local ref refs/storefront/upstream-news-seen remembers
# where the previous run stopped, so each run shows only what is new.
#   fork/scripts/upstream-news.sh [since]   (default: that ref, else the newest stable tag)
set -euo pipefail

REPO=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
cd "$REPO"
git fetch upstream --tags --quiet

SEEN=refs/storefront/upstream-news-seen
stable_tags() { git tag -l 'v[0-9]*' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V; }
BASE=$(git describe --tags --abbrev=0 --match 'v[0-9]*' --exclude '*-*' storefront)
STABLE=$(stable_tags | tail -1)
SINCE=${1:-$(git rev-parse -q --verify "$SEEN" || echo "$STABLE")}
OUT="${TMPDIR:-/tmp}/storefront-upstream-news"
mkdir -p "$OUT"
git log --no-merges --format='%h %s' "$SINCE..upstream/main" >"$OUT/commits.txt"
section() { printf '\n== %s\n' "$*"; }
pick() { grep -E "$@" "$OUT/commits.txt" || true; }

section "Versions"
echo "fork base:      $BASE ($(git log -1 --format=%cs "$BASE"))"
echo "newest stable:  $STABLE ($(git log -1 --format=%cs "$STABLE")), $(git rev-list --count "$BASE..$STABLE") commits past the base"
echo "upstream main:  $(git log -1 --format=%cs upstream/main), $(git rev-list --count "$STABLE..upstream/main") commits past $STABLE"
echo "newest nightly: $(git tag -l 'v*-nightly*' --sort=-creatordate | head -1)"
echo "new since:      $(git log -1 --format='%h %cs' "$SINCE") ($SINCE): $(wc -l <"$OUT/commits.txt") commits, all in $OUT/commits.txt"
for t in $(stable_tags); do
	if git merge-base --is-ancestor "$SINCE" "$t" && ! git merge-base --is-ancestor "$t" "$SINCE"; then
		echo "new stable tag in this range: $t"
	fi
done

section "By type"
sed -E 's/^[0-9a-f]+ ([a-z]+).*/\1/' "$OUT/commits.txt" | sort | uniq -c | sort -rn | head -8 || true
section "By scope (top 12)"
{ grep -oE '^[0-9a-f]+ [a-z]+\([^)]+\)' "$OUT/commits.txt" || true; } | sed -E 's/.*\(//;s/\)//' |
	sort | uniq -c | sort -rn | head -12 || true

section "Features and performance"
pick -E '^[0-9a-f]+ (feat|perf)'

section "Fixes in what we use or carry (B1-B3, F2-F8, N1-N3)"
pick -E '^[0-9a-f]+ fix' | grep -iE 'live activit|widget|dynamic island|deep link|dock|tab bar|composer|selection|subagent|delegat|effort|usage|limit|voice|dictat|speech|transcri|push|notif|apns|sleep|wake|idle|socket|reconnect|stale|mcp|webhook' || true

section "iPhone and iPad (mobile fixes, Android left out)"
pick -E '^[0-9a-f]+ fix\((mobile|web,mobile)\)' | grep -viE 'android' || true

section "Privacy"
pick -iE 'telemetry|analytic|posthog|trace|sentry|axiom|crash|update check|pseudonym|sign-in|privacy'
git diff --stat "$SINCE" upstream/main -- apps/server/src/telemetry packages/shared/src/cliRelease.ts \
	apps/mobile/app.config.ts infra/relay apps/server/src/relay apps/server/src/cloud | tail -8

git update-ref "$SEEN" upstream/main
section "Marked as seen"
echo "The next run starts at $(git rev-parse --short upstream/main). Show this range again with:"
echo "  fork/scripts/upstream-news.sh $(git rev-parse --short "$SINCE")"
