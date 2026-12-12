---
name: refactor
description: "Guides behavior-preserving refactors, simplifications, extractions, and restructuring with caller analysis and focused verification."
argument-hint: "<refactoring-target> [--scope=<file|module|project>] [--strategy=<safe|aggressive>]"
---

# Refactor

Accept a file path, symbol, structural pattern, or description as the target. `--scope=file` limits edits to one file, `module` (default) to the target module, and `project` permits edits across the codebase. Inspect callers outside the edit scope as needed. `--strategy=safe` (default) favors small, conservative steps; `aggressive` permits broader restructuring within scope, not behavior changes or weaker verification. Reject unknown flags or values. If the target, desired outcome, or necessary scope remains materially unclear after inspection, ask before editing.

1. **Map the contract.** Read the definition, callers, tests, and nearby patterns. Use `lsp_find_references` for symbol uses and text search for registrations, configuration, dynamic references, and external-facing names LSP may miss. Identify public interfaces, outputs, errors, side effects, and invariants to preserve. If a caller must change outside scope or a public contract would break, stop before that edit and resolve it with the user.
2. **Establish a baseline.** Find the project checks that exercise the affected paths. Run focused tests before risky changes; add a characterization test when a specific contract would otherwise go unverified. Record relevant existing failures rather than treating them as regressions.
3. **Change in small, reversible steps.** Work directly for routine refactors. For symbol renames, use `lsp_prepare_rename` first, confirm its target and the affected references fit scope, then use `lsp_rename` and inspect the diff. For AST rewrites, load `ast-grep`, preview without writing, and inspect every match before applying. Prefer precise patches for targeted structural moves. For requested library migrations, check current official docs for the replacement; do not upgrade dependencies as incidental cleanup.
4. **Verify the affected behavior.** Review the diff and check changed files with `lsp_diagnostics` where available. Run focused tests and applicable project type, lint, build, or integration checks; broaden only when caller impact requires it or the project mandates it. Exercise the real entry point when a user-facing path is at risk. Fix regressions or undo only your own offending hunks; preserve existing work. Never suppress diagnostics or weaken or delete tests to pass. Summarize the changes, checks run, and any limits on verification.
