---
name: programming
description: "Applies strict, modern language practice (typed errors, exhaustive match, tests that can fail) for Python, Rust, TypeScript, JavaScript, and Go. Use for work on .py, .rs, .ts, .js, or .go files."
---

# Programming

Make the smallest change that solves the real problem without weakening the contracts callers rely on.

## Start with the repository

Find the entry point, affected callers, and tests that define the behavior. Trace data and errors through the part you will change. For a bug, reproduce it when practical or trace the failing path to the violated assumption. Fix the shared cause rather than adding the same guard in multiple callers.

Follow the repository's supported versions, dependencies, conventions, and check commands. Prefer its existing helpers, types, and patterns; use the standard library or a dependency already in use before reaching for a new one. The references offer recipes, not reasons to switch package managers, runtimes, frameworks, test runners, or loggers. For a new project, choose only the tools its requirements justify. Do not install extra tooling or add CI just because a recipe includes it.

Keep unrelated edits out of the diff and preserve the user's work. For a rename or contract change, check references including tests, configuration, and dynamic consumers. Change a public contract only when the task calls for it; otherwise preserve signatures, defaults, error semantics, and side effects. Edit the source of generated artifacts and use the project's generator when regeneration is needed. For an in-scope dependency upgrade, check breaking changes (including pre-1.0 releases) and pins outside the manifest. Let the package manager regenerate lockfiles.

## Types, errors, and resource ownership

- **Parse at trust boundaries.** Turn incoming requests, configuration, and serialized data into typed values before business logic uses them. Check external input and domain invariants where they belong; do not repeat checks that a trusted type or constructor already guarantees.
- **Use types to distinguish real cases.** Give different IDs, units, and states distinct types where mixing them would cause bugs. Use tagged variants for alternatives and handle the variants you own exhaustively where the tooling permits. Treat unknown external variants as an explicit case. Prefer immutable values unless the operation needs mutation. Avoid unchecked casts, assertion operators, and suppressions as substitutes for fixing types.
- **Make failure part of the contract.** Use typed errors or explicit outcomes when callers need to distinguish cases. Add context while preserving the cause. Catch only what you can handle; let unexpected failures propagate to the boundary that can translate them into a response or exit status. Do not silently discard an error or hide it behind a success-shaped fallback.
- **Own what you start.** Close resources on success, failure, and cancellation using the project's scoped cleanup idiom. Tie background work to a lifecycle with a clear shutdown path. Reuse the existing timeout and retry policy; a retry is only safe when the operation can be repeated without unintended effects.

## Tests and verification

Test the behavior a caller can observe, at the cheapest layer that actually exercises it. Add or update a test when the task requires it or an important regression would otherwise go unnoticed. A regression test should distinguish the broken behavior from the fix. For precedence tests, use distinct values for the override and fallback; derive the expected result from the input, not from the output being checked.

Prefer real values or a small fake to mocks of internal calls. Use an integration test when the contract depends on a database, network adapter, or other boundary your unit test cannot exercise. Keep tests deterministic and isolated, including across simultaneous runs: use explicit completion signals, isolated fixtures, and unique resources rather than sleeps and shared paths. For prompt builders, test routing, conditional behavior, or runtime-consumed structure rather than pinning incidental prose. Never weaken or remove a failing test just to get a green run.

Run the repository's checks that cover what changed. Start with focused tests and applicable type or lint checks; broaden when shared contracts, build output, or higher-risk behavior are affected. When practical, exercise a user-visible change through its real entry point. If a check is unavailable, distinguish what you verified from what remains unverified.

## Keep the design readable

File size and parameter count are signals, not gates. A long cohesive module or signature can be clearer than a forced split. Separate independent responsibilities when it makes the in-scope change safer; group parameters when they form a real typed concept, not to hide their count. Prefer names that read directly at the call site. Trust an operation's documented result, but verify a separate postcondition when the result does not prove it.

Use the project's logger and field conventions if it logs. Log meaningful decisions or handled operational failures once, with stable messages and structured fields. Do not add routine logging to a project that does not need it.

## References, as needed

Open the reference that answers the question at hand; routine edits do not need a reference sweep.

| When you need | Start here |
|---|---|
| Python typing, data models, errors, async, or service recipes | [Python index](references/python/README.md) |
| TypeScript or JavaScript narrowing, config, lint, or backend patterns | [TypeScript / JavaScript index](references/typescript/README.md) |
| Go errors, concurrency, testing, or service boundaries | [Go index](references/go/README.md) |
| Rust ownership, API design, concurrency, or tests | [Rust index](references/rust/README.md) |
| Rust soundness work involving unsafe code, FFI, raw pointers, or lock-free internals | [Unsafe discipline](references/rust/unsafe-discipline.md), [Rust UB index](references/rust-ub/README.md) |
| Examples of design smells and when to leave them alone | [Code smells](references/code-smells.md) |
| Logger setup, level selection, or error reporting | [Logging](references/logging.md) |
