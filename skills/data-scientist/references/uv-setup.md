# Optional uv setup

Use existing tooling when it can answer the question. If uv would materially help,
check `uv --version` first. Ask for consent before installing uv, upgrading it, or
using it to provision packages or a Python runtime.

The bundled scripts check for and report the installed version by default. If a
working uv is already available, they leave it alone even with the install flag.

| Platform | Check only | Install if missing, after approval |
|---|---|---|
| macOS, Linux, WSL | `bash scripts/setup-uv.sh` | `bash scripts/setup-uv.sh --install` |
| Windows (PowerShell) | `.\scripts\setup-uv.ps1` | `.\scripts\setup-uv.ps1 -Install` |

The opt-in scripts use the official installer. For Git Bash, use the PowerShell
script instead. If using a package manager or an offline release archive, use that
method directly with the user's approval. The scripts never run self-update or
upgrade via a package manager.

If a newly installed binary is not found in an existing terminal, reopen the
terminal or add the installation directory to that shell's `PATH`. The scripts
also check the usual `~/.local/bin` or `%USERPROFILE%\.local\bin` in their own process.

`uv run --with ...` and `uv run --script ...` may provision dependencies separately
from installing uv itself; approval for installing the tool is not approval for
unrelated dependency or runtime changes.
