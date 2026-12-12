# Rust soundness checks

Review the affected unsafe contracts. For an audit, report findings without changing code; for a fix, address the requested behavior and its invariants.

## Core Philosophy

1. **Use Miri on affected paths.** Read the unsafe contract, identify tests that exercise it, and reproduce a suspected failure with a focused Miri run when feasible.
2. **Identify the violated invariant.** Use the [taxonomy](ub-taxonomy.md) when it helps diagnose the cause.
3. **Prove the invariant and test the fix.** Select the relevant checks below, including Tree Borrows for aliasing-sensitive paths when supported. For paths Miri cannot exercise (FFI, I/O), document the gap and collect appropriate complementary evidence. Passing tests do not prove soundness.

## The UB Taxonomy

Use the table to choose checks for the specific risk:

| # | Category | Miri? |
|---|----------|-------|
| 1 | Aliasing violations (Stacked/Tree Borrows) | YES |
| 2 | Data races | YES |
| 3 | Use-after-free / dangling pointers | YES |
| 4 | Uninitialized memory | YES |
| 5 | Invalid values (type invariant violations) | YES |
| 6 | Misaligned pointer access | YES |
| 7 | Pin invariant violations | PARTIAL |
| 8 | FFI boundary UB | LIMITED |
| 9 | Incorrect Send/Sync implementations | YES (via race) |
| 10 | Out-of-bounds memory access | YES |
| 11 | Provenance violations | YES (strict mode) |
| 12 | Double free / invalid free | YES |
| 13 | Library / unsafe contract violations | PARTIAL |
| 14 | Unwinding across extern "C" | PARTIAL |

## The Hunt Workflow

### Inventory for a full audit

1. **Find all `unsafe` blocks and `unsafe impl`s:**
   ```bash
   rg 'unsafe\s*(fn|impl|{|\{)' --type rust -n
   ```

2. **Find all `unsafe` trait implementations:**
   ```bash
   rg 'unsafe\s+impl\s+(Send|Sync)' --type rust -n
   ```

3. **Find transmute / pointer casts / raw pointer derefs:**
   ```bash
   rg '(transmute|transmute_copy|from_raw|into_raw|as_ptr|as_mut_ptr|offset|add|sub|read|write|copy|ptr::null)' --type rust -n
   ```

4. **Find FFI boundaries:**
   ```bash
   rg 'extern\s+"C"' --type rust -n
   ```

5. **Count and catalog.** Create a hit list: file, line, `unsafe` category, initial risk assessment (high/medium/low based on the UB taxonomy).

### Miri checks

Use the levels below to diagnose failures and select verification runs. Use a test filter (`-- test_name`) or select the affected crate when scope is known. Reserve full sweeps for full audits or unbounded changes.

**Level 1 — Default (Stacked Borrows):**
```bash
cargo +nightly miri test 2>&1
```

**Level 2 — Strict Provenance + Symbolic Alignment:**
```bash
MIRIFLAGS="-Zmiri-strict-provenance -Zmiri-symbolic-alignment-check -Zmiri-backtrace=full" \
  cargo +nightly miri test 2>&1
```

**Level 3 — Add preemption:**
```bash
MIRIFLAGS="\
  -Zmiri-strict-provenance \
  -Zmiri-symbolic-alignment-check \
  -Zmiri-preemption-rate=0.1 \
  -Zmiri-backtrace=full" \
  cargo +nightly miri test 2>&1
```

**Level 4 — Tree Borrows (second model confirmation):**
```bash
MIRIFLAGS="\
  -Zmiri-tree-borrows \
  -Zmiri-strict-provenance \
  -Zmiri-symbolic-alignment-check \
  -Zmiri-preemption-rate=0.1 \
  -Zmiri-backtrace=full" \
  cargo +nightly miri test 2>&1
```

**Interpret results:**
- Distinguish interpreter limitations, configuration errors and assertion failures from an actual UB diagnostic. Compare model-specific findings against the relevant safety contract.
- A green run covers only the exercised paths and schedules. Use supplementary tools for material gaps.

### Supplementary checks

For code Miri cannot fully cover:

**Concurrent code with custom atomics:**
```bash
RUSTFLAGS="--cfg loom" cargo test --lib --release -- loom_tests 2>&1
```

**FFI-heavy code:**
```bash
RUSTFLAGS="-Zsanitizer=address" cargo +nightly test -Zbuild-std --target $(rustc -vV | rg host | awk '{print $2}') 2>&1
```

**Untrusted input parsing:**
```bash
cargo +nightly fuzz run <target> -- -max_total_time=300 2>&1
```

### Verify the affected contract

For an authorized fix, protect the invariant in the API, document why it holds, and exercise the original failure and affected callers. Preserve useful regression coverage. Widen to the full suite when impact cannot be bounded or the project requires it. Reuse results for unchanged inputs. See [Miri and complementary tools](miri-sanitizers-loom.md) for specialized setups.

## SAFETY Comment Standard

Place a SAFETY comment next to the unsafe operation explaining:

1. What could go wrong.
2. **State the invariant** that makes this safe.
3. **Name who/what guarantees** the invariant (caller contract, type system, runtime check).

```rust
// SAFETY: [Category 4 — Uninitialized Memory]
// All N elements have been written to via `ptr::write` in the loop above.
// The loop runs exactly `len` times, and `len` was validated against the
// allocation size at line 42. MaybeUninit::assume_init is therefore sound.
unsafe { buf.assume_init() }
```

Bad SAFETY comments that must be rejected:
- `// SAFETY: we know this is safe` — Says nothing.
- `// SAFETY: this is fine because we tested it` — Testing does not prove absence of UB.
- `// SAFETY: the caller ensures correctness` — Which invariant? What is the contract?
- No SAFETY comment at all — Immediate failure.

Report the affected location, violated invariant, evidence, and paths that remain unverified. Include tool versions and invocation details when needed to reproduce the finding.

## Common Fix Patterns

### Aliasing → Use `UnsafeCell` or restructure borrows
```rust
// BEFORE (UB: &mut while & exists)
let ptr = slice.as_ptr();
let mut_ref = &mut slice[0];  // UB: ptr still usable

// AFTER
let mut_ref = &mut slice[0];
// ptr is never created / used across the mutable borrow
```

### Uninitialized → Use `MaybeUninit::write` + `assume_init`
```rust
// BEFORE (UB: mem::uninitialized)
let x: T = unsafe { std::mem::uninitialized() };

// AFTER
let x: T = unsafe {
    let mut uninit = MaybeUninit::<T>::uninit();
    uninit.write(initial_value);
    uninit.assume_init()
};
```

### Provenance → Use `expose_provenance` / `with_exposed_provenance`
```rust
// BEFORE (UB: provenance lost)
let addr = ptr as usize;
let recovered = addr as *const T;

// AFTER
let addr = ptr.expose_provenance();
let recovered = std::ptr::with_exposed_provenance::<T>(addr);
```

### Send/Sync → Remove manual impl, use PhantomData
```rust
// BEFORE (unsound)
unsafe impl Send for MyType {}

// AFTER — if MyType truly needs Send, prove it:
// SAFETY: [Category 9 — Send/Sync]
// MyType's only non-Send field is `*mut Buffer`. Access to the buffer
// is guarded by `self.lock: Mutex<()>`, which provides the
// happens-before guarantee required by Send.
unsafe impl Send for MyType {}
```

### FFI → Validate at boundary
```rust
// BEFORE (UB: null pointer from C becomes &T)
let result = unsafe { ffi_call() };

// AFTER
let raw = unsafe { ffi_call() };
let result = NonNull::new(raw).ok_or(Error::NullFromFfi)?;
```

## Activation

This skill activates when:
- The user requests a "UB audit", "miri sweep", "unsafe audit", "soundness check", "rustonomicon audit", "race hunt"
- The agent encounters `unsafe` code during a Rust task and needs to verify it
- Miri reports a failure and the agent needs to classify and fix it
- The user asks "is this sound?" about Rust code

**Prove each unsafe invariant in review. Use Miri and complementary checks to test affected paths, and report gaps explicitly.**
