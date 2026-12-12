#!/usr/bin/env bash
set -euo pipefail

log() { printf '[ensure-js-deps] %s\n' "$*" >&2; }

if [ "$#" -gt 1 ] || { [ "$#" -eq 1 ] && [ "$1" != "--install" ]; }; then
  log "usage: $0 [--install]"
  exit 2
fi

CACHE_DIR="${OMO_DATA_SCIENTIST_CACHE:-$HOME/.cache/omo-data-scientist}"
IMPORT_PATH="$CACHE_DIR/node_modules/@duckdb/node-api/lib/index.js"

if [ ! -f "$IMPORT_PATH" ]; then
  if [ "$#" -eq 0 ]; then
    log "package not cached; use an existing environment or pass --install after approval."
    exit 1
  fi
  if ! command -v bun >/dev/null 2>&1; then
    log "bun is required to populate the cache."
    exit 1
  fi
  log "installing @duckdb/node-api into $CACHE_DIR"
  mkdir -p "$CACHE_DIR"
  [ -f "$CACHE_DIR/package.json" ] || printf '{"name":"omo-data-scientist-cache","private":true}\n' > "$CACHE_DIR/package.json"
  (cd "$CACHE_DIR" && bun add @duckdb/node-api 1>&2)
fi

if [ ! -f "$IMPORT_PATH" ]; then
  log "install finished but $IMPORT_PATH is missing; inspect $CACHE_DIR"
  exit 1
fi

printf '%s\n' "$IMPORT_PATH"
