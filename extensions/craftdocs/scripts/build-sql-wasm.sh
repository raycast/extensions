#!/usr/bin/env bash
# Rebuilds assets/sql-wasm-fts5.{js,wasm} from published sources.
#
# The files are the stock sql.js release build with one extra SQLite option, SQLITE_ENABLE_FTS5,
# which Craft's search index needs and the official sql.js npm package leaves out.
#
#   sql.js      v1.17.0  https://github.com/sql-js/sql.js (commit pinned below)
#   SQLite      3.54.1   amalgamation, URL and SHA3-256 pinned by the sql.js Makefile
#   Emscripten  7.0.0    https://github.com/emscripten-core/emsdk (version pinned by sql.js)
#
# Usage: scripts/build-sql-wasm.sh
#   Needs git, make, curl, unzip, python3 (3.10+) and openssl. Everything is downloaded to a temporary folder.
#   Set EMSDK_DIR to reuse an existing emsdk checkout with Emscripten 7.0.0 activated.
set -euo pipefail

SQLJS_TAG="v1.17.0"
SQLJS_COMMIT="848ebd0a420191143abb45feba5cae2f8043d96a"
EMSCRIPTEN_VERSION="7.0.0"

assets="$(cd "$(dirname "$0")/../assets" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

if [ -z "${EMSDK_DIR:-}" ]; then
  EMSDK_DIR="$work/emsdk"
  git clone --quiet --depth 1 --branch "$EMSCRIPTEN_VERSION" https://github.com/emscripten-core/emsdk.git "$EMSDK_DIR"
  "$EMSDK_DIR/emsdk" install "$EMSCRIPTEN_VERSION"
  "$EMSDK_DIR/emsdk" activate "$EMSCRIPTEN_VERSION"
fi
# shellcheck disable=SC1091
EMSDK_QUIET=1 source "$EMSDK_DIR/emsdk_env.sh"
emcc --version | head -n 1 | grep -F " $EMSCRIPTEN_VERSION " || { echo "Expected Emscripten $EMSCRIPTEN_VERSION" >&2; exit 1; }

git clone --quiet --depth 1 --branch "$SQLJS_TAG" https://github.com/sql-js/sql.js.git "$work/sql.js"
cd "$work/sql.js"
[ "$(git rev-parse HEAD)" = "$SQLJS_COMMIT" ] || { echo "Unexpected sql.js commit" >&2; exit 1; }

# Fetch and verify SQLite here because the Makefile's own check needs sha3sum, which macOS lacks.
make_var() { sed -n "s/^$1 = //p" Makefile; }
sqlite="$(make_var SQLITE_AMALGAMATION)"
make "cache/$sqlite.zip" cache/extension-functions.c
[ "$(openssl dgst -sha3-256 -r "cache/$sqlite.zip" | cut -d' ' -f1)" = "$(make_var SQLITE_AMALGAMATION_ZIP_SHA3)" ] ||
  { echo "SQLite checksum mismatch" >&2; exit 1; }
[ "$(openssl dgst -sha1 -r cache/extension-functions.c | cut -d' ' -f1)" = "$(make_var EXTENSION_FUNCTIONS_SHA1)" ] ||
  { echo "extension-functions.c checksum mismatch" >&2; exit 1; }
unzip -q "cache/$sqlite.zip" -d sqlite-src
cp cache/extension-functions.c "sqlite-src/$sqlite/"
touch "sqlite-src/$sqlite"

mkdir -p dist
make dist/sql-wasm.js EMCC="emcc -DSQLITE_ENABLE_FTS5"

cp dist/sql-wasm.js "$assets/sql-wasm-fts5.js"
cp dist/sql-wasm.wasm "$assets/sql-wasm-fts5.wasm"
cd "$assets" && openssl dgst -sha256 -r sql-wasm-fts5.js sql-wasm-fts5.wasm
