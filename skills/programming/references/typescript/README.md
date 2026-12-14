# TypeScript and JavaScript

Keep the project's runtime, package manager, checker, formatter, and test runner. Follow its supported language targets and module conventions. The setup and stack recipes below are options for relevant work, not instructions to adopt a tool or change JavaScript into TypeScript.

## Patterns worth using

- Parse input from the network, disk, or user into a typed value with the project's schema or parser. Use `unknown` at an untrusted boundary and narrow it. Inside the domain, use deliberate shapes (`readonly` for values not meant to change, branded IDs when mixups matter).
- Prefer discriminated unions for distinct states or outcomes and an exhaustive `switch` for closed unions. Use `satisfies` to check a literal against a contract without widening it unnecessarily. Avoid `any`, double assertions, and postfix `!` in place of proof; optional chaining is useful only if absence is an allowed outcome.
- Use typed failures when callers need to distinguish cases. Treat caught values as unknown, handle only failures you recognize, and propagate the rest. A top-level handler can translate an unexpected failure into a response or exit status while preserving the original cause for diagnosis.
- Follow the project's async and HTTP abstractions. Propagate cancellation and timeout policy, handle non-success responses explicitly where the client does not, and retry only operations safe to repeat. Do not add a wrapper dependency simply to avoid a built-in API.
- In JavaScript, use the checked JSDoc conventions the project already supports. Keep type-only TypeScript syntax and TS-specific config advice to projects that use them.

## Find a recipe

| Need | Reference |
|---|---|
| Branded types, narrowing, `satisfies`, `assertNever` | [Type patterns](type-patterns.md) |
| Object shapes, `readonly`, boundary schemas | [Data modeling](data-modeling.md) |
| Result types, exception translation, cancellation | [Error handling](error-handling.md) |
| Compiler settings, including indexed access and optional properties | [Strict tsconfig](tsconfig-strict.md) |
| oxlint, `bun fmt`, and `bun check` setup, local copy rules, and suppression rationale | [Lint, formatting, and type check](oxc-lint.md) |
| Choosing a layout and tools for a new workspace | [Bootstrap options](bootstrap.md) |
| Hono handlers, schemas, and OpenAPI | [Backend stack](backend-hono.md) |

Use the existing checks that cover the work; running tests is not a substitute for the configured type check. The bundled [audit script](../../scripts/typescript/check-no-excuse-rules.ts) is optional unless the repository uses it. Follow the existing test style and assert behavior through the public surface rather than reaching into private members for convenience.
