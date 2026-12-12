# Python

Use the project's supported Python version, environment, type checker, formatter, and test runner. The stack and scaffold recipes below apply when choosing a new setup or working in that stack, not as migration or install instructions. A small script can use the surrounding environment without introducing a toolchain.

## Patterns worth using

- Annotate public boundaries and give data a shape: a `TypedDict` for a mapping contract, a dataclass for an internal value, or the project's schema parser for external input. Use a frozen dataclass when it models an immutable value, not for a mutable builder or an exception that needs normal traceback handling.
- Use `NewType` to distinguish IDs or units, `Protocol` for structural contracts, and generics for type-preserving helpers. Use `object` when the input truly may be anything, then narrow it. Do not rely on `Any` or casts to manufacture a domain type. Make `None` explicit in the return type when it is an outcome.
- For closed unions and enums, prefer `match` with `assert_never` where the checker can prove coverage. Use normal predicates for open-ended checks. For expected outcomes callers must distinguish, return a typed variant or raise a specific exception; when translating an exception, preserve its cause. A catch-all at an entry point should implement a real policy, not silently return `None`.
- Use `with` or `async with` for resource lifetime. Keep child tasks within their owner's scope and follow the project's runtime and cancellation conventions. Use its existing HTTP client with an appropriate timeout and retry policy rather than copying pool settings or installing a client for every network task.

## Find a recipe

| Need | Reference |
|---|---|
| Narrowing, `NewType`, `Final`, protocols | [Type patterns](type-patterns.md) |
| Dataclasses, typed mappings, schema models | [Data modeling](data-modeling.md) |
| Typed exceptions and explicit outcomes | [Error handling](error-handling.md) |
| Task groups and cancellation in AnyIO | [Async patterns](async-anyio.md) |
| HTTPX2 client tuning, when that client is used | [HTTP client](httpx2-optimization.md) |
| Polars and DuckDB patterns | [Data processing](data-processing.md) |
| Serialization in measured hot paths | [orjson](orjson-stack.md) |
| FastAPI and SQLAlchemy | [Web stack](fastapi-stack.md) |
| Typed agent dependencies and output | [PydanticAI](pydantic-ai.md) |
| Terminal UI | [Textual](textual-tui.md) |
| Packaging, type-checking, and lint config examples | [Strict pyproject](pyproject-strict.md) |
| Standalone script metadata and usage | [One-off scripts](one-liners.md) |
| Evaluating dependencies for a new component | [Library options](libraries.md) |

Use the repository's lint and type-check commands, plus tests that cover changed behavior. The bundled [audit script](../../scripts/python/check-no-excuse-rules.py) is optional unless the repository uses it; it includes opinionated checks beyond correctness, including module size. A finding there is not by itself a reason to restructure working code.
