# Recipes — copy-paste patterns by language

These are starting points, not exhaustive queries. Check the pattern against examples that should and should not match in your language and project.

Use them with the helper:

```bash
# Run from the skill directory, or use the absolute path to the helper.
python3 scripts/ast_grep_helper.py search 'console.log($MSG)' /path/to/project/src --lang ts
python3 scripts/ast_grep_helper.py replace 'console.log($MSG)' 'logger.info($MSG)' /path/to/project/src --lang ts
```

Or directly:

```bash
sg run -p 'console.log($MSG)' --lang ts src/
sg run -p 'console.log($MSG)' -r 'logger.info($MSG)' --lang ts --json=compact src/
```

Review the separate preview, then add `--apply` to the helper or replace `--json=compact` with `--update-all` on the CLI for an authorized change. Inspect the actual diff afterwards.

---

## TypeScript / TSX / JavaScript

### Find structural patterns

```typescript
// Every function declaration
function $NAME($$$PARAMS) { $$$BODY }

// Every async function
async function $NAME($$$PARAMS) { $$$BODY }

// Parenthesized arrow function with an expression or block body
($$$PARAMS) => $BODY

// Every method on a class
class $C { $$$ $METHOD($$$P) { $$$B } $$$ }

// Every console.* call
console.$METHOD($$$ARGS)

// Every JSX element of a given name
<MyComponent $$$PROPS>$$$CHILDREN</MyComponent>

// Every try/catch
try { $$$BODY } catch ($E) { $$$HANDLER }

// Every throw
throw $EXPR

// Every new expression
new $CLASS($$$ARGS)

// Every type assertion to any (anti-pattern!)
$EXPR as any
$EXPR as unknown as $T
```

For an import inventory, use `kind: import_statement` in a rule; a quoted `'$MOD'` in a pattern does not capture arbitrary module names as substrings.

### Rewrite preview

```bash
# Only for a module where logger is in scope and logger.info accepts the arguments.
sg run -p 'console.log($MSG)' -r 'logger.info($MSG)' --lang ts --json=compact src/example.ts
```

Use symbol-aware rename for bindings. For `require` migrations, `.then` conversions, or removing casts, search for candidates and edit with module, control-flow, or type context; a shape match alone does not preserve behavior.

---

## Python

For a definition inventory, use `kind: function_definition` or `kind: class_definition` in a Python rule. A header ending in `:` still needs a suite if used as a structural pattern.

```python
# Calls spelled print(...), including a shadowed print
print($$$ARGS)

# Every with-statement
with $CTX as $VAR: $$$BODY

# Every try/except
try: $$$BODY
except $EXC: $$$HANDLER

# Every list comprehension
[$EXPR for $VAR in $ITER]

# Type hints — Optional[X]
Optional[$T]

# Type hints — X | None (PEP 604)
$T | None
```

`print` keyword arguments and positional formatting do not map directly to a logger. For typing migrations, check the supported Python versions, how the names resolve, and any runtime use of annotations before editing imports or type expressions.

---

## Go

```go
// Every function
func $NAME($$$PARAMS) $$$RET { $$$BODY }

// Every method
func ($RECV $TYPE) $NAME($$$PARAMS) $$$RET { $$$BODY }

// The classic err nil-check
if err != nil { $$$BODY }

// Calls spelled fmt.<method>(...)
fmt.$METHOD($$$ARGS)

// Every defer
defer $EXPR

// Every goroutine
go $EXPR

// Every channel send/recv
$CH <- $VAL
$VAL := <-$CH

// Every type assertion
$EXPR.($TYPE)
```

Use `if err != nil { $$$BODY }` to find the shape of an error branch. Inspect the branch and return type before adding `%w`; `return $ERR` alone also matches successful returns, and a broad descendant match can reach other branches or closures.

---

## Rust

```rust
// Every fn
fn $NAME($$$PARAMS) -> $RET { $$$BODY }
fn $NAME($$$PARAMS) { $$$BODY }       // no return type

// Every async fn
async fn $NAME($$$PARAMS) -> $RET { $$$BODY }

// Every method on impl
impl $TYPE { fn $METHOD($$$P) -> $R { $$$B } }

// Every trait impl
impl $TRAIT for $TYPE { $$$ITEMS }

// Every match expression
match $EXPR { $$$ARMS }

// Functions with an explicit Result return type (does not check for ?)
fn $N($$$P) -> Result<$T, $E> { $$$ }

// .unwrap() / .expect() (anti-patterns)
$EXPR.unwrap()
$EXPR.expect($MSG)

// Every println!/eprintln!/format!
println!($$$ARGS)
format!($$$ARGS)
```

Treat `.unwrap()` matches as review candidates. Replacing them with `?` changes error behavior and requires a compatible enclosing return type.

---

## Java

```java
// Every public class
public class $NAME { $$$BODY }

// Every method (any modifier)
$$$MOD $RET $NAME($$$P) { $$$BODY }

// Every System.out.println / System.err.println
System.$STREAM.println($$$ARGS)

// Every try-with-resources
try ($$$RES) { $$$BODY } catch ($EXC $E) { $$$HANDLER }

// Every annotation usage
@$ANNOTATION
$DECL
```

---

## C / C++

```cpp
// Every printf-family call
printf($$$ARGS)
sprintf($$$ARGS)
fprintf($$$ARGS)

// Allocation and release call shapes (pairing requires data-flow analysis)
malloc($SIZE)
free($PTR)

// Every for-loop
for ($INIT; $COND; $POST) { $$$BODY }

// C++ smart pointer make
std::make_shared<$T>($$$ARGS)
std::make_unique<$T>($$$ARGS)
```

To audit allocation-size arithmetic, search for `malloc($N * sizeof($T))`. Changing `malloc` to `calloc` is not a syntax-only fix: initialization, size, and failure behavior matter.

---

## CSS

```css
/* Every rule with a specific property */
{ $$$ color: $VAL; $$$ }

/* Every @media query */
@media $QUERY { $$$BODY }

/* Every var() reference */
var($NAME)
```

---

## HTML

```html
<!-- Every script tag -->
<script $$$>$$$BODY</script>

<!-- Every link to stylesheet -->
<link rel="stylesheet" href=$URL />
```

An attribute wildcard does not establish that `alt` is absent. Match the `img` tag and explicitly test for the absence of an `alt` attribute; include both plain and self-closing tags in tests.

---

## Bash / Shell

```bash
# Every for-loop
for $VAR in $$$LIST; do $$$BODY; done

# Every if-statement
if $$$COND; then $$$BODY; fi

# Every function definition
$NAME() { $$$BODY }

# Every subshell call
$( $$$CMD )
```

---

## YAML rule recipes (for `sg scan`)

These are full YAML rules you can drop in `rules/*.yml` and run via `sg scan`. See `references/yaml-rules.md` for the full schema.

### no-console (TypeScript)

```yaml
id: no-console
language: TypeScript
severity: warning
message: "Review this console call"
rule:
  pattern: console.$METHOD($$$ARGS)
```

### no-as-any (TypeScript)

```yaml
id: no-as-any
language: TypeScript
severity: error
message: "`as any` defeats type safety. Use a proper type."
rule:
  pattern: $EXPR as any
```

### empty-catch (JavaScript)

```yaml
id: empty-catch
language: JavaScript
severity: error
message: "Catch body contains only whitespace."
rule:
  kind: catch_clause
  has:
    field: body
    kind: statement_block
    regex: '^\{\s*\}$'
```

### Review print calls (Python)

```yaml
id: print-to-logger
language: Python
severity: hint
message: "Check whether this print call should remain user-visible output"
rule:
  pattern: print($$$ARGS)
```

### no-unwrap (Rust)

```yaml
id: no-unwrap
language: Rust
severity: warning
message: "Avoid .unwrap() in production code; propagate or handle the error."
rule:
  pattern: $EXPR.unwrap()
```

---

## See also

- `references/patterns.md` — meta-variable rules.
- `references/yaml-rules.md` — full YAML rule schema (atomic / relational / composite / transform / fix).
- `references/cli.md` — `sg run`, `sg scan`, `sg test`, `sg new`.
- Official catalog: <https://ast-grep.github.io/catalog/> (community-maintained, browse by language).
