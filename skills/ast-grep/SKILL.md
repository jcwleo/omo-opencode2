---
name: ast-grep
description: "Searches and rewrites code by AST shape across 25 languages. Use for syntax patterns, codemods, and YAML rules; use text search for strings/comments, glob for filenames, and language tooling for symbol identity and references."
---

# ast-grep

Choose the tool by what must match:

- **Syntax:** use ast-grep for the shape of a call, declaration, import, or control-flow block. `console.log($$$ARGS)` matches call syntax, not a particular symbol binding.
- **Text or paths:** use `grep` / `rg` for literal strings, comments, or regex; use `glob` for filenames.
- **Symbols or semantics:** use language tooling for definitions, references, and rename; use a type checker or an appropriate analyzer when the answer depends on types or data flow.

## Tool entry points

Use the `ast_grep` MCP tools when available; look up their schemas in Code Mode. `search` and `rewrite` take a `pattern`, `language`, and explicit `paths`; `rewrite` also takes `rewrite` text. `scan` takes explicit `paths` and exactly one of `ruleFile` or `inlineRules`. It does not discover `sgconfig.yml`. Use `sg scan` or the helper's `scan` subcommand for project config discovery.

The bundled `scripts/ast_grep_helper.py` wraps a local ast-grep binary; resolve the script path relative to this skill and run it from the project directory. You can also invoke `sg` directly (`ast-grep` on Linux to avoid the system `sg` command). If no usable binary is available, check with the user before running any installer, package-manager command, or download.

---

## Writing patterns

### 1. ast-grep is NOT regex

The wildcards are `$VAR` (one AST node) and `$$$` (zero or more nodes). Regex syntax isn't interpreted as regex:

| You wrote | What ast-grep saw | What you wanted |
|---|---|---|
| `foo\|bar` | bitwise-or of `foo` and `bar` | run two separate searches |
| `.*foo` | not a code pattern | use `rg` |
| `\w+` | not parseable | `$VAR` to capture any identifier |
| `[a-z]` | character class, not parseable | switch to `rg` |

The helper's `validate` subcommand detects common mistakes heuristically. It is not a parser; a plausible result is not proof the pattern works.

### 2. Patterns must be valid code

Use one parseable syntax shape. A bare Python `def $FN($$$):` lacks a suite; use a `kind: function_definition` rule for a definition inventory or a pattern with a body if you need captures. Use `--selector` or a YAML `pattern` with `context` / `selector` for a node that only parses inside a larger construct. Check tricky patterns against representative positive and negative examples.

---

## The helper script — `scripts/ast_grep_helper.py`

A single-file Python 3 stdlib wrapper.

### `search` — find all matches of a pattern

```bash
python3 scripts/ast_grep_helper.py search 'console.log($MSG)' src/ --lang ts
```

The helper checks the pattern offline first and may reject a valid pattern that looks like regex (for example, a union type using `|`). Use `--force` to proceed past the hints once you have checked the intended syntax.

Flags:
- `--lang ts` (or any of the 25 languages; aliases like `js`, `py`, `rs`, `kt` accepted)
- `--globs '!**/*.test.ts'` (repeatable; prefix `!` to exclude)
- `-C 3` (context lines)
- `--json-out` (raw JSON instead of human format)

### `replace` — rewrite by pattern, dry-run by default

```bash
# Dry-run preview (default — no files mutated)
python3 scripts/ast_grep_helper.py replace 'console.log($MSG)' 'logger.info($MSG)' src/ --lang ts

# Apply only after reviewing the separate dry run
python3 scripts/ast_grep_helper.py replace 'console.log($MSG)' 'logger.info($MSG)' src/ --lang ts --apply
```

The helper:
1. Validates both `pattern` and `rewrite` for hint-detectable mistakes.
2. Runs pass 1 with `--json=compact` to collect matches and show a preview.
3. If `--apply` is set, runs pass 2 with `--update-all` to mutate files. This internal preview is not a review checkpoint; run the read-only invocation separately first.

### `scan` — run YAML rules

```bash
# Discover sgconfig.yml from cwd and run all rules
python3 scripts/ast_grep_helper.py scan src/

# Run a single rule file (read-only)
python3 scripts/ast_grep_helper.py scan -r rules/no-console.yml src/

# Inspect proposed replacements as JSON before applying
sg scan -r rules/no-console.yml --json=compact src/

# Apply fixes for the reviewed rule only, after inspecting its read-only scan
python3 scripts/ast_grep_helper.py scan -r rules/no-console.yml -U src/

# Compact terminal diagnostics (for GitHub annotations use sg scan --format github)
python3 scripts/ast_grep_helper.py scan --report-style short src/
```

### `validate` — offline pattern check (no `sg` call)

Useful for CI lints, pre-commit hooks, and quick sanity checks:

```bash
python3 scripts/ast_grep_helper.py validate '\w+' --lang ts
# → exit 2: regex \w not supported. Use $VAR for identifiers.

python3 scripts/ast_grep_helper.py validate 'console.log($MSG)' --lang ts
# → exit 0: pattern looks plausible for ast-grep.
```

### `langs` / `doctor` / `install`

```bash
python3 scripts/ast_grep_helper.py langs       # list 25 supported languages and aliases
python3 scripts/ast_grep_helper.py doctor      # check ast-grep binary availability
python3 scripts/ast_grep_helper.py install     # only with permission; delegates to the installer
```

`new` and `test` subcommands proxy directly to `sg new` and `sg test`.

---

## Direct `sg` use (when the helper isn't enough)

The helper is opinionated. For full control, drop to `sg`. The skill ships a CLI cheat sheet in `references/cli.md`. The minimal idioms:

```bash
# Search
sg run -p 'console.log($MSG)' --lang ts src/

# Search with JSON for scripting
sg run -p 'console.log($MSG)' --lang ts --json=compact src/ | jq '.[] | .file'

# Rewrite, dry-run
sg run -p 'console.log($MSG)' -r 'logger.info($MSG)' --lang ts --json=compact src/

# Rewrite, apply only after reviewing the separate dry run
sg run -p 'console.log($MSG)' -r 'logger.info($MSG)' --lang ts --update-all src/

# Search code from stdin (set the language explicitly)
echo 'console.log("hi")' | sg run -p 'console.log($MSG)' --lang js --stdin

# Debug a pattern that returns 0 matches
sg run -p 'console.log($MSG)' --lang js --debug-query=ast --stdin <<< 'console.log("hi")'

# Run YAML rules
sg scan src/

# Inline YAML rule matching a TODO identifier, not comments
sg scan --inline-rules '
id: no-todo
language: TypeScript
severity: warning
rule: { pattern: TODO }' src/
```

When using `sg` directly in a shell, **always single-quote patterns** so `$VAR` is not expanded by the shell.

---

## Preview, apply, verify

1. Limit the rule to the requested paths and globs. Run a **separate read-only preview**: omit `apply` for MCP `rewrite` or `scan`, omit `--apply` / `-U` for the helper, or use the CLI's `--json=compact` without `--update-all` or `--interactive`.
2. Inspect the paths, matches, and proposed replacements. Narrow and preview again if the results are unexpected, incomplete, or truncated. Check semantic preconditions such as symbol binding and required imports separately.
3. Apply only the reviewed pattern or rules with the same scope (`apply: true`, helper `--apply`, or CLI `--update-all` without `--json`). If the files or rules changed since the preview, preview again.
4. Inspect the actual working-tree diff and run the relevant checks. Use the pre-apply baseline for files that were already modified or untracked; a tool's preview or “applied” count is not evidence of the final changes.

---

## When `sg` returns 0 matches but you know the code is there

In priority order:

1. **Run the helper's `validate` subcommand** — checks for common mistakes such as regex syntax or missing bodies.
2. **Check `--lang`** — `sg` infers from extension; if you pass a `.tsx` file with `--lang ts` (not `tsx`), JSX won't parse.
3. **Inspect the parsed query** with `--debug-query=ast` and an explicit language. Check the actual matches on a representative sample too: the debug tree can contain placeholder-related parse errors.
4. **Inspect a literal snippet of the target syntax** with `--debug-query=cst` to identify the kind to match. The flag prints the query tree, not the tree of the searched file.

Do not blindly retry with variations. Each failure has a reason; surface it.

---

## When to use YAML rules vs inline `-p` patterns

**Use inline `-p`** when:
- One-off ad-hoc query.
- The pattern is simple (no constraints, no fix template).
- You're exploring.

**Use YAML rules** (file under `rules/`, run via `sg scan`) when:
- The pattern is reused (lint rule, codemod that runs in CI).
- You need `constraints`, `transform`, complex `inside`/`has`, or composite logic.
- You want auto-fix (`fix:` field).
- You want to test the rule (snapshot tests via `sg test`).

The full YAML rule schema is in `references/yaml-rules.md`. Project setup (`sgconfig.yml`, `ruleDirs`, `utilDirs`) is in `references/sgconfig.md`.

---

## Output formats

- `sg run --json=compact` produces an array of match objects: `{ file, range: {start, end}, text, replacement?, lines, language, ... }`. Pipe through `jq` for further processing.
- Without `--json`, `sg` produces human-readable colored output suitable for terminals.
- The helper's default output is human-readable (file:line:column + match preview). Pass `--json-out` for raw JSON.
- The helper's `replace` prints per-location replacements in dry-run mode. The apply count comes from its internal preview; verify against the real diff.

---

## References

1. `references/patterns.md` — meta-variables, naming rules, strictness levels. Read when you're unsure why a pattern doesn't match.
2. `references/pitfalls.md` — the failure-mode field guide. Read when 0 matches surprises you.
3. `references/recipes.md` — copy-paste patterns by language. Read first when you start a new task.
4. `references/cli.md` — `sg run`, `sg scan`, `sg test`, `sg new`, `sg lsp`. Read when the helper isn't enough.
5. `references/yaml-rules.md` — YAML rule schema. Read when you outgrow inline patterns.
6. `references/sgconfig.md` — project-level configuration. Read when you set up `sg scan` for a real project.
7. `references/install.md` — optional per-OS installation methods.
