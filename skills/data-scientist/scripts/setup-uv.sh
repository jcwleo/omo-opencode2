#!/usr/bin/env bash
set -euo pipefail

log() { printf '[setup-uv] %s\n' "$*"; }

if [ "$#" -gt 1 ] || { [ "$#" -eq 1 ] && [ "$1" != "--install" ]; }; then
  log "usage: $0 [--install]"
  exit 2
fi

if ! command -v uv >/dev/null 2>&1; then
  export PATH="$HOME/.local/bin:$PATH"
fi
if command -v uv >/dev/null 2>&1; then
  uv --version
  exit
fi
if [ "$#" -eq 0 ]; then
  log "uv not found; pass --install only after approval (see references/uv-setup.md)."
  exit 1
fi

case "$(uname -s)" in
  Darwin|Linux) ;;
  *)
    log "use the platform-specific setup in references/uv-setup.md."
    exit 1
    ;;
esac

if command -v curl >/dev/null 2>&1; then
  curl -LsSf https://astral.sh/uv/install.sh | sh
elif command -v wget >/dev/null 2>&1; then
  wget -qO- https://astral.sh/uv/install.sh | sh
else
  log "curl or wget is required by this installer wrapper."
  exit 1
fi

uv --version
