#!/bin/bash
# bundle-rcc.sh - regenerate assets/rcc, the copy of the rcc scripts this
# extension ships, from an exact tag of the public repository.
#
#   scripts/bundle-rcc.sh v1.0.4    rebuild assets/rcc from that tag
#   scripts/bundle-rcc.sh --check   prove assets/rcc is exactly the tag and
#                                   commit it says it came from
#
# Nothing is compiled or edited: every file is byte for byte the one in the
# repository. The compiled terminal menu (rcc-ui) is not part of the copy.
set -euo pipefail

REPO="https://github.com/thousandflowers/Raccoon"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$ROOT/assets/rcc"
README="$ROOT/README.md"
MAX_BYTES=1000000

fail() {
	echo "bundle-rcc: $*" >&2
	exit 1
}

recorded() { sed -n "s/^- $1: //p" "$DEST/SOURCE.md"; }

check=false
if [[ "${1:-}" == "--check" ]]; then
	check=true
	TAG="$(recorded Tag)"
else
	TAG="${1:-}"
fi
[[ "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "usage: scripts/bundle-rcc.sh vX.Y.Z | --check"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$TAG" "$REPO.git" "$work/repo"
COMMIT="$(git -C "$work/repo" rev-parse HEAD)"
[[ "$(cat "$work/repo/VERSION")" == "${TAG#v}" ]] || fail "$TAG does not contain version ${TAG#v}"

mkdir "$work/rcc"
git -C "$work/repo" archive HEAD rcc VERSION LICENSE lib ':(glob)bin/*.sh' | tar xf - -C "$work/rcc"

cat > "$work/rcc/SOURCE.md" <<EOF
# Where these files come from

Unmodified copy of the \`rcc\` shell scripts. Do not edit it here.

- Repository: $REPO
- Tag: $TAG
- Commit: $COMMIT

Regenerate with \`scripts/bundle-rcc.sh $TAG\`, verify with \`scripts/bundle-rcc.sh --check\`.
EOF

bytes="$(find "$work/rcc" -type f -exec cat {} + | wc -c | tr -d ' ')"
[[ "$bytes" -le "$MAX_BYTES" ]] || fail "the copy is $bytes bytes, over the $MAX_BYTES limit"

if [[ "$check" == true ]]; then
	diff -r "$work/rcc" "$DEST" || fail "assets/rcc is not what $TAG contains"
	echo "assets/rcc is exactly $TAG ($COMMIT), $bytes bytes"
	exit 0
fi

rm -rf "$DEST"
mkdir -p "$(dirname "$DEST")"
cp -R "$work/rcc" "$DEST"

# The README names the version in one marked line, so it cannot fall behind.
line="The included copy is **rcc ${TAG#v}**, from tag [\`$TAG\`]($REPO/tree/$TAG) (commit \`${COMMIT:0:7}\`)."
grep -q '^The included copy is \*\*rcc ' "$README" || fail "README.md has no 'The included copy is' line to update"
LINE="$line" perl -pi -e 's/^The included copy is \*\*rcc .*$/$ENV{LINE}/' "$README"

echo "assets/rcc rebuilt from $TAG ($COMMIT), $bytes bytes"
