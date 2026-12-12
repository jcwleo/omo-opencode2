# Unsafe Discipline

The reason Chris Allen's "implementing a persistent memory arena in Rust was not hard" works: the unsafe surface area is microscopic, it lives behind one newtype with one constructor, and every block has a SAFETY comment that names a specific invariant. Coding agents follow the pattern mechanically once the shape is established.

## The Three Required Components

Every `unsafe` block needs all three. No exceptions.

1. **Safe wrapper.** No `unsafe fn` or raw pointer types in the crate's public API. If a caller needs to construct an instance, the constructor either does the work safely or is `unsafe` with a documented contract.
2. **SAFETY comment.** A `// SAFETY:` line within 5 lines above the `unsafe { ... }` block, stating which invariant is upheld and where it comes from. Generic phrases ("this is safe because we checked") fail review.
3. **Miri evidence.** Test the affected unsafe path using the [Rust UB workflow](../rust-ub/README.md). If Miri cannot exercise the path (FFI, syscalls), document why and provide complementary evidence. Tests do not replace the invariant proof.

## The Wrapper Pattern (`NonNull<T>` style)

Reference the screenshot Chris Allen quoted - `std::ptr::NonNull<T>`. Mirror this shape for every raw pointer, raw slice, raw transmute, or uninit memory operation in your own code.

```rust
use core::marker::PhantomData;
use core::ptr::NonNull;

/// An exclusive borrow of an initialized `T`, represented as a raw pointer.
#[derive(Debug)]
#[repr(transparent)]
pub struct InitPtr<'a, T> {
    inner: NonNull<T>,
    _marker: PhantomData<&'a mut T>,
}

impl<'a, T> InitPtr<'a, T> {
    /// Construct from a borrow that already guarantees validity and exclusivity.
    pub fn new(value: &'a mut T) -> Self {
        Self { inner: NonNull::from(value), _marker: PhantomData }
    }

    /// Wrap a raw pointer the caller asserts is valid.
    ///
    /// # Safety
    ///
    /// For `'a`, `ptr` must be non-null, properly aligned, and have provenance
    /// permitting reads and writes of a live, initialized, valid `T`. The caller
    /// must uphold the same aliasing and access rules as an exclusive `&'a mut T`;
    /// no external access may invalidate references derived from this wrapper.
    pub unsafe fn new_unchecked(ptr: *mut T) -> Self {
        // SAFETY: caller upholds non-null per the function contract.
        Self { inner: unsafe { NonNull::new_unchecked(ptr) }, _marker: PhantomData }
    }

    pub fn as_ref(&self) -> &T {
        // SAFETY: construction guarantees a valid exclusive borrow for 'a.
        // The shared reborrow cannot outlive &self or overlap as_mut.
        unsafe { self.inner.as_ref() }
    }

    pub fn as_mut(&mut self) -> &mut T {
        // SAFETY: construction guarantees a valid exclusive borrow for 'a.
        // &mut self prevents overlapping reborrows through the wrapper.
        unsafe { self.inner.as_mut() }
    }
}
```

The list of features this single shape gives you:

- Safe construction requires an existing exclusive borrow; raw construction requires an explicit `unsafe` obligation. Non-null and alignment checks alone do not establish validity, provenance, or lifetime.
- The agent cannot leak the raw pointer; `as_ref` / `as_mut` return safe references with proper lifetimes.
- No manual `Send`/`Sync` impls are needed for this example. Prove their invariants separately if required.
- `#[repr(transparent)]` preserves the layout of the `NonNull<T>` field; it does not establish the wrapper's safety contract at an FFI boundary.

## SAFETY Comment Grammar

Every comment maps one-to-one to an invariant. Format:

```rust
// SAFETY: <which invariant is upheld>: <how it is established here>.
```

Anti-examples (do not pass review):

```rust
// SAFETY: this is fine
// SAFETY: we know what we're doing
// SAFETY: the caller will not pass null
// SAFETY: tested
```

Good examples:

```rust
// SAFETY: `len <= self.capacity` was checked at line 87 and `self.ptr` was
// allocated by the same allocator we are reading through.

// SAFETY: `self.inner` comes from a live exclusive borrow of an initialized,
// aligned `T`; its provenance permits this read and no external writer races it.

// SAFETY: We hold `&mut self`, so no concurrent reader exists. The slice
// reference is dropped before the next `&self` borrow because we shrink the
// returned scope manually.
```

## Persistent Memory Arena Pattern (the Chris Allen example)

A persistent memory arena (PMA) is an `mmap`-backed bump allocator that survives process restarts. It is the classic "lots of unsafe under one safe surface" project.

Shape:

```rust
pub struct Arena {
    map: Mmap,          // wraps `mmap(2)` - safe wrapper from `memmap2` crate
    head: AtomicUsize,  // current bump offset, atomic for multi-writer if needed
}

impl Arena {
    pub fn open(path: &Path, capacity: usize) -> std::io::Result<Self> { /* mmap, init header */ }

    pub fn alloc<T>(&self, value: T) -> Result<Handle<T>, ArenaFull> {
        let layout = Layout::new::<T>();
        let aligned = align_up(self.head.load(Acquire), layout.align());
        let next = aligned.checked_add(layout.size()).ok_or(ArenaFull)?;
        if next > self.map.len() { return Err(ArenaFull); }
        // CAS the head forward; retry on contention.
        // ... omitted for brevity ...

        // SAFETY: `aligned + layout.size() <= self.map.len()` was just proven.
        // The mmap region is exclusively owned by this arena while we hold the
        // bump. `aligned` is aligned to `layout.align()` by `align_up`. No
        // other writer can have observed this offset because the CAS above
        // returned `Ok`.
        let ptr = unsafe { self.map.as_mut_ptr().add(aligned) }.cast::<T>();
        // SAFETY: `ptr` is non-null (mmap base + offset), aligned (above),
        // exclusively owned (CAS), and we are about to initialize it.
        unsafe { ptr::write(ptr, value) };

        // SAFETY: same invariants; we wrap the now-initialized pointer in the
        // safe handle which encapsulates further accesses.
        Ok(unsafe { Handle::new_unchecked(ptr, self) })
    }
}

pub struct Handle<'a, T> {
    inner: InitPtr<'a, T>,
    _arena: PhantomData<&'a Arena>,
}
```

Three `unsafe` blocks, three SAFETY comments, one safe handle type emerging on the other side. The agent now uses `Handle<T>` everywhere - never `*mut T`.

## Miri Invocation

```bash
# install once
rustup install nightly
rustup component add miri rust-src --toolchain nightly

# run the regression test that exercises the affected unsafe path
MIRIFLAGS="-Zmiri-strict-provenance -Zmiri-symbolic-alignment-check -Zmiri-preemption-rate=0.1" \
  cargo +nightly miri test -- test_name
```

What miri catches that the borrow checker cannot:

- Use-after-free
- Double-free
- Reads of uninitialized memory
- Pointer-from-integer reconstruction that violates strict provenance
- Alignment lies (transmuting unaligned data)
- Stacked borrows / Tree borrows aliasing violations
- Data races (single-threaded model, but catches concurrent access through `UnsafeCell` misuse)
- Atomic ordering bugs in some patterns
- Memory leaks (reported by default at exit; `-Zmiri-ignore-leaks` turns it off)

## FFI Declarations (Rust 2024)

The 2024 edition makes the unsafety of FFI items visible at the declaration:

```rust
use core::ffi::{c_char, c_int};

// SAFETY: these signatures match <string.h>/<stdlib.h> for every target we build.
unsafe extern "C" {
    /// No preconditions: callable from safe code.
    pub safe fn abs(x: c_int) -> c_int;
    /// Caller must pass a valid NUL-terminated string.
    pub unsafe fn strlen(s: *const c_char) -> usize;
}

// Exported symbol: the attribute itself is unsafe because a name clash is UB.
#[unsafe(no_mangle)]
pub extern "C" fn mylib_version() -> u32 { 3 }
```

- A bare `extern "C" { ... }` block is a hard error in the 2024 edition; write `unsafe extern` and mark each item `safe fn` (no caller obligations) or `unsafe fn`. Marking an item `safe` is a promise you make for every caller; when in doubt, it is `unsafe`.
- `#[no_mangle]`, `#[export_name]`, and `#[link_section]` are written `#[unsafe(...)]`.
- A panic that unwinds out of an `extern "C"` function aborts the process (1.81+). Catch it with `std::panic::catch_unwind` at the boundary and return an error code; use `extern "C-unwind"` only when the foreign side is built to unwind.

## Uninitialized Memory

`MaybeUninit<T>` is the only way to hold memory that is not yet a valid `T`. `mem::uninitialized()` is always wrong, and `mem::zeroed()` is UB for any type whose all-zero bit pattern is invalid (references, `NonZero*`, `bool`-bearing enums, most `repr(Rust)` structs). An uninitialized array is `[const { MaybeUninit::<T>::uninit() }; N]`; write every element through `MaybeUninit::write`, then convert once, with a SAFETY comment stating that all `N` elements were written.

## When Miri Cannot Run

Certain paths are off-limits for miri: most syscalls beyond a curated allowlist, real network I/O, `std::process` calls, OS-specific FFI, hardware-dependent intrinsics on non-x86. Strategy:

1. **Isolate.** Put the un-mirifiable code in its own module behind `#[cfg(feature = "ffi-real")]` or similar.
2. **Mock at the boundary.** For everything below the FFI boundary, write a safe Rust fake (a `Vec<u8>`-backed "disk", a fake clock, an in-memory socket pair). Expose it as a trait the production code consumes.
3. **Test the fake under miri.** The fake implementation exercises the same logic minus the syscall. If the logic is unsafe (raw pointer manipulation in the fake "disk" buffer), miri catches the bug.
4. **Test the real path under regular `cargo test`.** With `cargo nextest run --features ffi-real`. No miri, but the surface area is now just the syscall boundary.
5. **Document.** A `# Safety` section in the rustdoc names the obligations the FFI puts on us, and a `# Testing` section explains the mock-vs-real split.

## Loom for Concurrency

When `unsafe` participates in a concurrent algorithm (lock-free queue, hazard pointers, custom Arc), miri's single-thread model is insufficient. Use `loom`:

```rust
#[cfg(loom)]
use loom::sync::atomic::{AtomicUsize, Ordering};
#[cfg(not(loom))]
use std::sync::atomic::{AtomicUsize, Ordering};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[cfg(loom)]
    fn concurrent_push_pop() {
        loom::model(|| {
            let queue = std::sync::Arc::new(MyQueue::new());
            let q1 = std::sync::Arc::clone(&queue);
            let q2 = std::sync::Arc::clone(&queue);
            let h1 = loom::thread::spawn(move || q1.push(1));
            let h2 = loom::thread::spawn(move || q2.pop());
            h1.join().unwrap();
            h2.join().unwrap();
        });
    }
}
```

Run: `RUSTFLAGS="--cfg loom" cargo test --release`. Loom systematically explores the interleavings its bounded model allows for the test scope; combined with miri on the single-thread paths, that is strong machine-checked evidence, not a proof over every execution.

## The Forbidden List

Reject in code review, automatic CI fail:

- `unsafe { ... }` with no SAFETY comment within 5 lines above.
- `unsafe { unsafe_op_a(); unsafe_op_b(); }` (multiple unsafe ops in one block - split them, one SAFETY each). Clippy: `multiple_unsafe_ops_per_block`.
- `unsafe fn` exposed publicly without a documented `# Safety` section in rustdoc.
- `std::mem::transmute` for anything but lifetime extension on the same layout (and that should usually be `core::mem::transmute_copy` or `bytemuck::cast` if the relayout is well-defined).
- `std::ptr::read_unaligned` / `write_unaligned` without a comment explaining why aligned access is impossible.
- `from_raw_parts` / `from_raw_parts_mut` without proving the source pointer's provenance covers the entire slice.
- `Arc::get_mut_unchecked`, `Box::leak` to bypass ownership, `MaybeUninit::assume_init` on partially-initialized data, `mem::uninitialized`, `mem::zeroed` for a type whose all-zero pattern is not valid.
- `unsafe impl Send`, `unsafe impl Sync` on types containing raw pointers, without a comment naming exactly which interior-mutability rule is upheld.
- Any `unsafe` block whose justification depends on "in practice this never happens".

## The One-Line Summary

> Wrap once. Prove once. Test under miri. Never let `unsafe` escape.
