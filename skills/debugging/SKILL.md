---
name: debugging
description: "Diagnose crashes, hangs, wrong results, silent failures, leaks, and async or binary behavior with a reproduction, distinguishing evidence, and a verified fix."
---

# Debugging

1. **Reproduce.** Identify the actual entry point, runtime, and build. Record the smallest safe scenario, expected behavior, and observed failure before editing. Reuse an existing failing case if it captures the bug.
2. **Trace the cause.** Follow the failing path upstream. Turn uncertainty into a prediction and run the smallest probe that can disprove it. Capture the relevant observation and its source, separately from your interpretation. Prefer observed behavior over a plausible code-reading story; label inference and missing evidence.
3. **Fix and verify.** Explain how the cause produces the symptom. Where safe, isolate the suspected change and compare behavior with and without it. Fix the mechanism at its source. Re-run the same failing case, keep a regression test at the owning boundary where appropriate, and run the affected checks and original user path when they prove something distinct. Say what could not be verified.
4. **Clean up.** Undo only your temporary hunks and close or remove only resources you created and can identify. Preserve pre-existing work and requested evidence. See [owned cleanup](references/methodology/09-cleanup.md).

Use `read`, `grep`, and `glob` to trace code, `shell` for bounded local probes, and LSP tools for symbol navigation or diagnostics. For authorized changes use the session's available editing tools (`patch` or `edit`/`write`). Prefer the least invasive probe. Isolate scratch paths, listeners, and environment overrides per run. Do not automatically install tools or change privileged or shared settings. Follow `omo-browser` for authorized browser access. Use synthetic inputs and capture only evidence free of secrets, private payloads, and personal data.

Keep binary and network diagnostics within authorized, defensive work; do not use this workflow to develop or reproduce exploits.

If a probe stops distinguishing causes, change the evidence source or test a load-bearing assumption. An independent check is optional when it could resolve material uncertainty; a concrete permission, safety, or product decision belongs to the user, regardless of how many probes ran.

## References by need

- [Environment and safe setup](references/methodology/00-setup.md) and [distinguishing probes](references/methodology/02-investigate.md)
- [Intermittent failures](references/methodology/03-flaky-triage.md), [reframing a stalled investigation](references/methodology/04-oracle-triple.md), and [user decisions](references/methodology/05-escalate.md)
- [Partial runtime evidence](references/methodology/partial-runtime-evidence.md) when the real operation is unavailable
- [Confirming and fixing the cause](references/methodology/06-fix.md) and [verification on the real surface](references/methodology/08-qa.md)
- Runtime details: [Python](references/runtimes/python.md), [Node / Bun / Deno](references/runtimes/node.md), [Rust](references/runtimes/rust.md), [Go](references/runtimes/go.md), [native binaries](references/runtimes/native-binary.md), and [bundled apps](references/runtimes/bundled-js-binary.md). For an unfamiliar executable, check its format and bundler markers before choosing a native or bundled-app workflow.
- Specialist tools: [browser QA](references/tools/browser-qa.md), [DAP](references/tools/dap.md), [Ghidra](references/tools/ghidra.md), [pwndbg](references/tools/pwndbg.md), [Frida](references/tools/frida.md), and [local binary fixtures with pwntools](references/tools/pwntools.md).
