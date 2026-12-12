#!/usr/bin/env bash
set -euo pipefail

log() { printf '[ensure-py-deps] %s\n' "$*" >&2; }

install=false
if [ "${1:-}" = "--install" ]; then
  install=true
  shift
fi
if [ "$#" -gt 1 ] || [[ "${1:-}" == -* ]]; then
  log "usage: $0 [--install] [python-executable]"
  exit 2
fi
PYTHON_BIN="${1:-python3}"

if ! command -v "$PYTHON_BIN" >/dev/null 2>&1 && [ ! -x "$PYTHON_BIN" ]; then
  log "python executable not found: $PYTHON_BIN"
  exit 1
fi

TAG="$("$PYTHON_BIN" -c 'import sys; print(f"cp{sys.version_info[0]}{sys.version_info[1]}")')" \
  || { log "not a working python interpreter: $PYTHON_BIN"; exit 1; }
CACHE_DIR="${OMO_DATA_SCIENTIST_CACHE:-$HOME/.cache/omo-data-scientist}"
SITE_DIR="$CACHE_DIR/py-$TAG"

if [ ! -d "$SITE_DIR/polars" ] || [ ! -d "$SITE_DIR/pyarrow" ]; then
  if [ "$install" = false ]; then
    log "packages not cached; use an existing environment or pass --install after approval."
    exit 1
  fi
  if ! command -v uv >/dev/null 2>&1; then
    log "uv is required to populate the cache (see references/uv-setup.md)."
    exit 1
  fi
  log "installing polars + pyarrow for $TAG into $SITE_DIR"
  mkdir -p "$SITE_DIR"
  uv pip install --python "$PYTHON_BIN" --target "$SITE_DIR" polars pyarrow 1>&2
fi

if [ ! -d "$SITE_DIR/polars" ] || [ ! -d "$SITE_DIR/pyarrow" ]; then
  log "install finished but the cache is incomplete; inspect $SITE_DIR"
  exit 1
fi

printf '%s\n' "$SITE_DIR"
