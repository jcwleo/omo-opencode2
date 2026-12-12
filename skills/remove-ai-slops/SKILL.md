---
name: remove-ai-slops
description: "Cleans up AI-generated code smells in recent branch changes or an explicit file list without changing observable behavior. Also provides read-only review criteria."
argument-hint: "[file ...]"
---

# Remove AI Slops

An explicit list of file paths is the edit scope. Validate the paths; do not silently fall back to branch scope on invalid input. With no paths, use the branch diff against the merge base of the intended comparison branch: prefer the user's base, then the PR base or an unambiguous repository default. Ask if the base cannot be determined. Include uncommitted changes only when part of the requested scope and preserve all unrelated hunks, staged or unstaged. Skip deleted, binary, generated, vendored, and lock files in the default scope.

## Review criteria

Use these criteria on the diff, tests, and affected production code. A review request authorizes findings, not edits: cite the location, concrete cost or regression risk, and the evidence that an exception does not apply. Do not infer authorship from style.

- **Unnecessary code and abstraction.** Prefer deleting demonstrably unused code, reusing an existing seam, or using an equivalent native, standard-library, or already-installed feature before simplifying in place. Flag speculative interfaces, pass-through wrappers, needless extraction, parsing, or normalization, and wrong-layer dependencies or hidden effects. Keep real test seams, framework boundaries, and established compatibility paths. Verify dynamic, reflective, and string-based references before declaring code dead.
- **Redundant defense.** Flag duplicate checks, impossible branches, and broad catches that silently swallow errors. Keep boundary validation, I/O handling, nullable data handling, and deliberate top-level error translation. Types alone do not prove runtime input is safe. Remove a boundary guard only when an equivalent check covers the same inputs and a focused malformed-input regression demonstrates the protection remains.
- **Noise and complexity.** Flag comments that restate code, debug leftovers, and stale TODOs; retain rationale, workarounds, meaningful limits, and given/when/then markers. Flag nesting or mixed responsibilities when they obscure behavior, not because a file crosses a size threshold. Consolidate duplication only when it expresses the same contract; leave independently evolving cases separate.
- **Hidden cost.** Flag repeated work, allocation, or I/O only when the simpler alternative is demonstrably equivalent. Check order, duplicates, evaluation timing, side effects, and errors before hoisting, switching to sets or lazy iteration, or batching. Leave subtle algorithm changes and unmeasured hot-path tuning out of cleanup.
- **Test value.** Flag missing coverage for concrete regression risks and tests that are excessive, tautological, deletion-only, or mirror implementation details. A test for a removed path is useful only if it protects a real observable contract. Do not add word counts or wording pins for prose; check machine-consumed fields or examples through their real parser or validator when relevant.

## When cleanup is requested

Work directly within scope. Trace callers and identify the behavior to preserve: public signatures, types, results, errors, edge cases, and side effects. Before a behavior-sensitive edit, run focused existing regression tests and add the narrowest missing check when a concrete risk warrants it. If you cannot establish a useful baseline for that edit, leave it alone. Review prose directly unless it has a machine-consumed contract.

Apply only justified changes. Inspect the resulting diff for unintended contract changes and orphaned references. Run applicable project checks: focused unit or integration tests, diagnostics and type checking, lint, and configured static or security checks. Fix introduced failures or undo only your own offending hunks, never restore whole files over uncommitted work. Do not suppress diagnostics or delete or weaken tests to make checks pass. Report what changed, which checks ran, and what was left intact or unverified when that matters.
