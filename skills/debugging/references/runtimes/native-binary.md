# Native Binary Debugging (No Source / Reverse Engineering)

For authorized diagnosis of binaries without trustworthy source, such as stripped builds, firmware, or vendored libraries.

This reference **coordinates** the triage and dynamic work. The heavy tools each have their own reference:
- **Static decompilation** → [tools/ghidra.md](../tools/ghidra.md)
- **Interactive debugging** → [tools/pwndbg.md](../tools/pwndbg.md)
- **Scripted local fixtures** → [tools/pwntools.md](../tools/pwntools.md)

Use an isolated environment for dynamic work on an authorized target. If executing the artifact is unsafe, use static evidence and state the verification gap.

---

## ⚠️ STOP — is this actually a stripped C/C++ binary?

A growing share of "binaries" are actually **bundled high-level apps** — Bun SEA, Node SEA, Deno compile, pkg, nexe, Electron, Tauri, PyInstaller. Their workflow is completely different: the high-level source is recoverable with the right per-bundler tool (often plaintext, sometimes V8 cache / `.pyc` / eszip needing extra tooling), and Ghidra against the runtime VM wastes hours.

Quick check:

```bash
file ./target                                                    # Mach-O / ELF / PE - inconclusive
du -h ./target                                                   # 50 MB+ for a "simple CLI" → suspect bundled
strings -n 12 ./target | rg -i 'bun|node_modules|webpack|esbuild|deno|pkg/lib|electron|pyinstaller|nexe|NODE_SEA_FUSE|tauri' | head -5
```

**If any hits** → close this file, open [bundled-js-binary.md](bundled-js-binary.md) instead. Following the Ghidra/pwndbg path on a bundled-app binary wastes hours decompiling the runtime VM while the app-level bundle is recoverable with the right per-bundler tool (plaintext for Bun/pkg/nexe/Electron-asar; eszip / V8-cache / `.pyc` for Deno / Node SEA / PyInstaller).

If `file` says "Mach-O" or "ELF", `du` is < 20 MB, and the strings check is empty → continue here.

---

## Diagnostic options

Start by identifying the artifact, then choose the least invasive observation that answers the question.

```
  [1] Triage           →  what kind of binary is this?
  [2] Dynamic tracing  →  what syscalls / libcalls does it make?
  [3] Static analysis  →  what does it DO, in readable form? (Ghidra)
  [4] Dynamic debug    →  confirm hypotheses at runtime (pwndbg)
  [5] Scripted repro   →  lock the bug with a pwntools script
  [6] TDD + fix / report
```

Use triage to narrow the scope before decompiling large binaries. Dynamic tracing is optional when static evidence or a source-level reproduction is more direct.

---

## [1] Triage — 5-minute fingerprint

```bash
# Basic identity
file ./target
#   elf, mach-o, pe? 32/64-bit? dynamically linked? stripped?

# Architecture details
readelf -h ./target                    # ELF header: entry point, arch, type
lipo -info ./target 2>/dev/null        # macOS: universal binary?

# Look for non-sensitive identifiers relevant to the failure rather than dumping strings.

# Imported symbols (what does it link against?)
nm -D ./target 2>/dev/null              # dynamic symbols
objdump -T ./target 2>/dev/null         # same, alternate tool
readelf -d ./target                     # dynamic section (NEEDED libs)
ldd ./target 2>/dev/null                # resolved library paths

# Is it stripped?
nm ./target 2>/dev/null | head          # empty? stripped. full? not stripped.
file ./target                           # will say "stripped" or "not stripped"
```

### ⚠️ `strings -n N` silently drops short content

`strings` prints runs of printable characters of length **≥ N**. With `-n 8`, **anything shorter than 8 chars sandwiched between non-printable bytes is dropped silently**. This includes:

- Short identifier interpolations in templates (`${x}`, `${i}`, `${R}`)
- Short embedded constants (`v3`, `null`, integer immediates as bytes)
- Short error codes between binary padding

Real example: a JavaScript template literal `<INSTRUCTIONS>\n${x}\n</INSTRUCTIONS>` came out of `strings -n 8` as `<INSTRUCTIONS>\n</INSTRUCTIONS>` — the `${x}` (4 chars) was dropped. A consumer reading the dump would conclude the template was empty. It is not.

Use `strings` for fingerprinting. For byte-accurate results on a known non-sensitive region, read bytes directly:

```bash
# Count occurrences of a needle
LC_ALL=C grep -aoc 'NEEDLE' ./target

# Find offsets
LC_ALL=C grep -aob 'NEEDLE' ./target | head

# Or via Python for byte-precise context
python3 -c "
import sys
data = open('./target','rb').read()
needle = b'NEEDLE'
pos = data.find(needle)
print(repr(data[max(0,pos-100):pos+200]))
"
```

If you must keep using `strings`, lower the threshold: `strings -n 1 -t x ./target | rg ...`. The signal-to-noise drops sharply but short content is preserved.

### Sanitizer build for a crashing C/C++ binary

If the binary can be rebuilt from C/C++ sources, reproduce the crash with sanitizers before
trying to infer the fault from stripped machine code. AddressSanitizer catches out-of-bounds
accesses and use-after-free; UndefinedBehaviorSanitizer reports undefined operations.

```bash
# Rebuild with source locations and runtime checks enabled
CFLAGS='-g -O1 -fsanitize=address,undefined' \
CXXFLAGS='-g -O1 -fsanitize=address,undefined' \
make all
./target
```

The sanitizer report identifies the invalid access and its allocation/free or undefined
operation stack, often making the root cause clear before dynamic analysis. For a binary
that cannot be rebuilt, continue with the native tracing and debugger workflow below.

---

## [2] Dynamic tracing — what does it actually call?

Use tracing when the call boundary distinguishes the cause. Bound output and use synthetic inputs; avoid collecting private data, raw buffers, or credentials.

### Linux: strace + ltrace

Prefer counts or bounded summaries over argument logging for syscall and library-call tracing.

### macOS: Mach-O specifics

**SIP block reality check.** With System Integrity Protection enabled (default on every modern macOS), `dtruss` / `dtrace` will **silently fail** to attach to:
- Anything in `/usr`, `/bin`, `/sbin`, `/System`
- Apple-signed binaries (Xcode CLT, Homebrew formulae from Apple-distributed taps)
- Notarized vendor binaries (Bun, Deno, Docker Desktop, etc.)

An empty trace is not evidence of no activity. If tracing requires privileges or SIP changes, leave them unchanged and use Mach-O metadata, an authorized local debugger session, or app-level evidence.

**Mach-O metadata inspection (no SIP issues, no debugger needed):**

```bash
# Architecture and slices
file ./target                                    # arm64 / x86_64 / universal
lipo -info ./target                              # which architectures included
lipo -thin arm64 ./target -output "$scratch/target-arm64" # task-owned scratch

# Headers & load commands (segments, dylibs, code-signature pointer)
otool -h ./target                                # Mach header (cputype, ncmds, flags)
otool -l ./target | head -100                    # load commands; entitlements live in code-signature blob, see codesign below

# Dynamic library dependencies (macOS equivalent of ldd)
otool -L ./target                                # linked dylibs with versions
dyld_info ./target                               # macOS 13+, more detailed than otool -L

# Disassembly
otool -tv ./target | head -200                   # quick disassembly without Ghidra
otool -tV ./target                               # with symbol-resolved branches

# Imported / exported symbols (Apple `nm`, NOT GNU)
nm -u ./target                                   # undefined references = imports
nm -gU ./target                                  # external defined = exports
# Note: GNU `-D`/dynamic flags are not honored on Apple `nm`; use the above forms.
symbols -fullSourcePath -onlyWithDebugInfo ./target  # if any debug info survives

# Code signature & entitlements (entitlements come from codesign, NOT otool)
codesign -dv --entitlements :- ./target 2>&1     # signature info + entitlements XML on stdout
spctl --assess --type execute -vv ./target       # Gatekeeper assessment

# Cert chain — extract to a temp dir to avoid creating files named -0/-1 in cwd
tmp=$(mktemp -d)
codesign -dvv --extract-certificates="$tmp/cert" ./target 2>&1
ls -la "$tmp"

# Strings inside specific segments only (less noise than full-binary strings)
otool -s __TEXT __cstring ./target               # C string section
otool -s __TEXT __const ./target                 # constants section
```

**Interactive debugging on macOS — use `lldb`, not `gdb`.**

Prefer an existing `lldb` installation on macOS rather than modifying the debugger's signing or system trust.

```bash
# Start lldb
lldb ./target

# Set arguments
(lldb) settings set target.run-args arg1 arg2

# Run with breakpoints
(lldb) breakpoint set --name function_name        # symbol-based
(lldb) breakpoint set --address 0x1000034c0       # address-based
(lldb) breakpoint set --regex '.*decode.*'         # regex over symbols

# Run / step / inspect
(lldb) run
(lldb) bt                                          # backtrace
(lldb) frame variable                              # locals
(lldb) register read                               # all registers
(lldb) memory read --size 8 --format x --count 16 $sp   # 16 qwords from stack
(lldb) disassemble --frame                         # current function
(lldb) image list                                  # loaded modules
(lldb) image lookup -a 0x1000034c0                 # which module + symbol owns this address

# Process attach to running process
(lldb) process attach --pid <verified-pid>

# Print Mach-O specific
(lldb) image dump sections ./target
(lldb) image dump symtab ./target
```

### Data watchpoints — catch the corruption, not just the crash

When a value is already wrong by the time execution reaches the crash, watch the memory
address for writes and stop at the instruction that corrupts it. Use the address of the
field or buffer identified from the static/dynamic hypothesis; see [tools/pwndbg.md](../tools/pwndbg.md)
for the richer pwndbg watchpoint workflow rather than duplicating it here.

```text
# lldb: watch writes to an address (replace with a valid expression/address)
(lldb) watchpoint set expression -- <addr>

# gdb: stop on writes, or on reads when a read is the first observable symptom
(gdb) watch *(<type> *)<addr>
(gdb) rwatch *(<type> *)<addr>
```

A watchpoint is most useful after narrowing the suspect object: continue from its
allocation or initialization, and inspect the backtrace and writer when it triggers.
Hardware watchpoint slots are limited, so remove broad watchpoints before adding more.

**Diagnosing library-loading failures:** When an existing task-owned fixture uses a shim, distinguish these causes without changing security settings:

1. **SIP / restricted process** (target has the `__RESTRICT,__restrict` section, is setuid/setgid, or is a platform/Apple-signed binary): dyld unconditionally strips all `DYLD_*` env vars before the process starts. Nothing you set will reach the target.
2. **Hardened runtime + library validation** (`CS_RUNTIME` flag set, `com.apple.security.cs.disable-library-validation` entitlement absent): the process accepts `DYLD_INSERT_LIBRARIES` but **rejects** loading any dylib that isn't signed by the same Team ID or by Apple. Symptom: shim is found but not loaded; check `log show --predicate 'eventMessage CONTAINS "library validation failed"'`.
3. **Notarization / Gatekeeper translocation**: the binary may be running from a translocated path; relative paths in `DYLD_INSERT_LIBRARIES` won't resolve. Use absolute paths.

Check each:

```bash
# Restrict segment present? (case 1)
otool -l ./target | grep -A2 __RESTRICT
# Hardened runtime flag? (case 2)
codesign -d --verbose=4 ./target 2>&1 | grep -iE 'flags=|CodeDirectory'
# Look for "0x10000(runtime)" or similar in the flags line.
# Disable-library-validation entitlement?
codesign -d --entitlements :- ./target 2>&1 | grep disable-library-validation
```

**App-level evidence:** Use known non-sensitive status fields and synthetic inputs. If you cannot observe the network boundary through an application-supported local fixture, use [partial runtime evidence](../methodology/partial-runtime-evidence.md). Do not change system proxy settings or trust certificates.

### What to look for

| Observation | Hypothesis |
|---|---|
| Opens a different synthetic fixture than expected | Configuration lookup or path resolution may be wrong |
| `connect(... 1.2.3.4:443)` | Phones home or depends on an external service |
| `getenv("FOO")` returning NULL | Env var expected but not set |
| Repeated `poll`/`epoll_wait` with no progress | Stuck on I/O; check downstream |
| `SIGSEGV` caught by signal handler | Custom crash recovery — often hides the real bug |
| `dlopen("libfoo.so.42")` | Dynamic plugin loading; check plugin path |

---

## [3] Static analysis with Ghidra

When triage + tracing have narrowed you to "something in function X" or "the crypto routine is weird", open Ghidra.

See the [Ghidra reference](../tools/ghidra.md) for import, analysis and decompilation.

Ghidra's decompiler turns machine code into readable-ish C. That's usually what you want. Stay in the Decompiler view; drop to Listing (disassembly) only when the decompiler punts.

---

## [4] Dynamic debugging with pwndbg

Once static analysis gives you a hypothesis ("this branch at 0x401234 is where the validation fails"), confirm it at runtime with pwndbg.

The [pwndbg reference](../tools/pwndbg.md) describes the context view for inspecting registers, stack and disassembly together.

Typical pwndbg flow:

```
$ gdb ./target                                 # pwndbg loads automatically if installed
pwndbg> break *0x401234                        # break at the address static analysis flagged
pwndbg> run arg1 arg2
# At the breakpoint:
pwndbg> context                                # registers + stack + disasm
pwndbg> telescope $rdi                         # walk pointers at $rdi
pwndbg> x/20xw $rsp                            # raw dump of stack
pwndbg> ni / si                                # step next / step instruction
```

---

## [5] Scripted reproduction with pwntools

For an ordinary diagnostic input, use the smallest local process test that captures the behavior. Use pwntools only if prompt-driven input makes a normal test awkward.

See [local fixture guidance](../tools/pwntools.md). Keep the same assertion before and after the fix so it distinguishes the failing and corrected behavior.

---

## [6] Fix or report

If source is available, fix the mechanism there and verify a fresh build. Otherwise, report the affected build, a safe local reproduction, the relevant evidence and any uncertainty. Do not patch an installed or shared executable in place.

---

## Silent-failure patterns in native binaries

| Pattern | Why it's silent |
|---|---|
| Ignored libc return codes (`read`, `write`, `malloc`) | Bug continues with garbage data; no check |
| Signal handler swallows SIGSEGV | Crash converted to "something didn't work"; no log |
| `setjmp`/`longjmp` unwinding over cleanup | Resources leak silently |
| Thread-local error state never read (`errno`, `GetLastError`) | Error happened, nobody asked |
| Recovered assertion failure in release build | `assert` compiled out; precondition violations silently corrupt |
| Dangling pointer reads after free | Often looks like valid data until it doesn't |

---

## Cleanup

Apply [owned cleanup](../methodology/09-cleanup.md) to debugger sessions, extracted slices and certificates, and scratch output. Leave shared crash storage and system settings untouched.
