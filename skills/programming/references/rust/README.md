# Rust

Use the crate's supported toolchain, feature sets, dependencies, lint config, async runtime, and test workflow. The references are recipes for relevant work, not a starter dependency list for every new crate.

## Patterns worth using

- Borrow input when ownership is unnecessary; accept ownership when the function needs to store or consume the value. Keep clones and allocations intentional. Choose `Cow`, arenas, or caller-provided buffers when the API or measurements justify the added complexity, not simply because a path might be hot.
- Put invariants in types when it simplifies callers: newtypes for distinct units or validated values, enums for alternatives, type-state when it prevents costly transition mistakes. Match owned enums exhaustively; handle unknown variants of external non-exhaustive enums deliberately rather than adding an unconditional warning.
- Keep recoverable errors in `Result`; use `?` and the crate's error types to preserve context and causes. Avoid `unwrap` or `expect` where input or I/O can fail, and do not discard a `Result` without a deliberate handling policy. Use `From` for lossless conversions and `TryFrom` for checked ones. Where overflow matters, state whether arithmetic is checked, saturating, or wrapping.
- Use RAII for deterministic cleanup. Keep locks and borrows out of suspension points when they would block progress, and handle cancellation before spawning work that can outlive its caller.
- Prefer safe code. If unsafe internals are needed, keep the unsafe region small, state the invariants in `SAFETY` comments, and expose a safe interface only if it can uphold those invariants for all safe callers. Document caller obligations on unsafe APIs. For changes affecting FFI, raw pointers, initialization, or concurrency soundness, select checks for the invariant at risk (for example Miri, sanitizers, or concurrency modeling where applicable). A passing run is evidence for the exercised paths, not proof of soundness.

## Find a recipe

| Need | Reference |
|---|---|
| Newtypes, validated construction, type-state | [Type-state](type-state.md) |
| Allocation, `const`, layout, scope guards | [Zero-cost safety patterns](zero-cost-safety.md) |
| Public API, conversion and trait design, rustdoc | [API design](api-design.md) |
| Safe wrappers and `SAFETY` comments | [Unsafe discipline](unsafe-discipline.md) |
| UB categories and tool selection | [Rust UB index](../rust-ub/README.md), [UB taxonomy](../rust-ub/ub-taxonomy.md), [Miri, sanitizers, and Loom](../rust-ub/miri-sanitizers-loom.md) |
| Task ownership, `select!`, cancellation in Tokio | [Async patterns](async-tokio.md) |
| Synchronization, channels, atomics | [Concurrency](concurrency.md) |
| Cargo config, lint and workspace examples | [Strict Cargo config](cargo-strict.md) |
| Round-trip, property, and snapshot tests | [Testing patterns](proptest-insta.md) |
| Macro hygiene and diagnostic spans | [Macros](macros.md) |
| HTTP services | [Axum stack](axum-stack.md) |
| CLI commands and diagnostics | [Clap stack](clap-stack.md) |
| Dependency choices and trade-offs | [Library options](libraries.md) |
| Standalone scripts | [One-off scripts](one-liners.md) |

Use the repository's checks for the affected targets and features. For performance work, compare relevant before-and-after measurements; for a public API change, cover caller-visible success and failure and update examples that demonstrate the contract.
