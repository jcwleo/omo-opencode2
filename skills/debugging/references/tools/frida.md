# Frida — Hook a Live Process and See Real Values at Runtime

**https://frida.re**

Frida can observe function calls inside an authorized local process without changing the binary on disk. Use targeted hooks on synthetic fixtures to observe call counts, flags, or return codes.

Choose Frida over Ghidra when you need runtime values (actual arguments, return codes, heap contents) or when the binary's control flow is too obfuscated for static analysis to resolve.

---

## Prerequisites

```bash
frida --version                    # verify
```

Use an existing installation. If permissions, SIP, or ptrace policy block attach, leave them unchanged and use other evidence.

---

## Target discovery with `frida-ps`

```bash
frida-ps                         # list local processes
```

---

## `frida-trace` — zero-code entry point

`frida-trace` auto-generates JavaScript handler stubs for every matched function. You don't write any code to start.

```bash
frida-trace -f ./target -i "open"  # launch a local synthetic fixture from task-owned scratch
```

Generated handler files land in `__handlers__/`. Each looks like:

```js
// __handlers__/libSystem.B.dylib/open.js
{
  onEnter(log, args, state) {
    log("open called");
  },
  onLeave(log, retval, state) {
    log(`  => ${retval}`);
  }
}
```

Edit that file, save, and `frida-trace` hot-reloads it. This is the fastest path from "I wonder what this function receives" to a concrete answer.

---

## The JS agent API

When `frida-trace` isn't enough, you write a JS agent and load it with `frida` or from a Python host script. These are the building blocks.

### Find a function

```js
// By exported symbol name
const openPtr = Module.getExportByName(null, "open");  // null = any module

// By offset in a stripped binary (get the offset from Ghidra)
const base = Module.getBaseAddress("target");
const funcPtr = base.add(0x1a3c);
```

### Intercept calls

```js
Interceptor.attach(openPtr, {
  onEnter(args) {
    // args[0], args[1], ... are NativePointer objects
    const flags = args[1].toInt32();
    send({ event: "open", flags: flags });
  },
  onLeave(retval) {
    // retval is the return value as a NativePointer
    send({ event: "open_ret", fd: retval.toInt32() });
  }
});
```

Avoid raw argument or memory dumps. Keep diagnostic hooks observational.

---

## Python host script

A host script lets you load a JS agent, receive `send()` messages, and post-process results from the Python side.

```python
import frida, sys

with open("agent.js") as f:
    agent_source = f.read()

def on_message(message, data):
    if message["type"] == "send":
        print(f"[*] {message['payload']}")
    else:
        print(f"[!] {message}")

session = frida.attach(int(sys.argv[1]))
script = session.create_script(agent_source)
script.on("message", on_message)
script.load()

try:
    sys.stdin.read()                 # block until Ctrl+C
finally:
    session.detach()
```

The agent runs inside the target; the host script stays in your terminal and prints structured output.

---

## Output-budget discipline

**Hooking a hot function (e.g. `malloc`, `read`) will flood your context with thousands of lines.** Don't print every call. Aggregate in the agent and report a summary.

```js
// Count calls, report every 1000
let callCount = 0;
Interceptor.attach(mallocPtr, {
  onEnter(args) {
    callCount++;
    if (callCount % 1000 === 0) {
      send({ event: "malloc_summary", total_calls: callCount });
    }
  }
});
```

Alternatives: filter by argument value, only log calls from a specific caller module, or batch into an array and `send()` on a timer.

---

## ⚠️ Gotchas

**Attach vs. spawn.** `frida -p <pid>` attaches to an already-running process. If you need to catch early initialization (constructors, `main` entry), spawn the process with `frida -f ./target`. Frida pauses it at startup. Resume with `%resume` in the REPL or by calling `device.resume(pid)` from Python.

**Stripped binaries have no symbol names.** `Module.getExportByName` returns null for internal functions. You must find the function offset in Ghidra, then compute the address at runtime:

```js
const addr = Module.getBaseAddress("target").add(0x4a20);
Interceptor.attach(addr, { /* ... */ });
```

**A crashing target ends the session.** Record the relevant crash signal and verify the target identity before any new attach.

**Thread safety.** `onEnter`/`onLeave` fire on multiple threads. Keep shared state to simple counters.

---

## Cleanup

Detach through the session handle. Follow [owned cleanup](../methodology/09-cleanup.md) for helpers, generated handlers and any process you launched.
