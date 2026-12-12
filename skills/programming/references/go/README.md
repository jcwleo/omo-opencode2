# Go

Follow the repository's Go version, module layout, format and lint settings, error conventions, and test commands. Use the service stack already in place. The tooling and scaffold references describe options for a new project or an explicitly requested setup change.

## Patterns worth using

- Decode external input at the boundary. Use named types for IDs and units that must stay distinct, and constructors with unexported fields when validity needs to be maintained after construction. Choose value or pointer receivers based on type semantics and existing conventions; do not copy a value that owns a lock.
- Check returned errors and use sentinels or typed errors for cases callers should distinguish. Add context and preserve the cause with `%w` when callers are meant to inspect it with `errors.Is` or `errors.As`. Return errors for recoverable failures instead of panicking. Handle boundary translation once.
- Choose an enum-like type or explicit variants when they make the contract clearer. A type switch over a sealed interface is not checked for exhaustiveness by the compiler; do not assume an enum linter proves coverage of the interface variants.
- Pass `context.Context` first where work needs cancellation, deadlines, or request lifetime. Propagate it rather than replacing it in leaf calls. Give each goroutine an owner and a way to finish, and arrange resource cleanup after successful acquisition.
- For interface or generated-contract changes, follow the repository's generation workflow. For behavioral tests, table-driven cases can cover meaningful input classes compactly. Use race or leak checks when the change affects shared state or goroutine lifetime and the project supports them.

## Find a recipe

| Need | Reference |
|---|---|
| Named types, constructors, variants, generics | [Type patterns](type-patterns.md) |
| Boundary decoding and domain vs. storage types | [Data modeling](data-modeling.md) |
| Wrapping, sentinels, typed errors | [Error handling](error-handling.md) |
| Context, worker lifetime, synchronization | [Concurrency](concurrency.md) |
| Table tests, fakes, integration, and leak detection | [Testing](testing.md) |
| Middleware, streaming, graceful shutdown | [HTTP backend](backend-stack.md) |
| Connect, gRPC, codegen, streaming | [RPC](grpc-connect.md) |
| Queries, pooling, and migrations | [sqlc and pgx](sqlc-pgx.md) |
| Commands and signal handling | [Cobra CLI](cobra-stack.md) |
| Terminal models and CJK input | [Bubble Tea TUI](bubbletea-v2.md) |
| Linter configuration examples | [Strict lint config](golangci-strict.md) |
| New module layout and task configuration | [Bootstrap options](bootstrap.md) |
| Evaluating dependencies and tool choices | [Library options](libraries.md) |
| Standalone scripts | [One-off scripts](one-liners.md) |
