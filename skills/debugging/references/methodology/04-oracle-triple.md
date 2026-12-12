# Reframe a stalled investigation

Change angles when plausible explanations all predict the same result, a direct observation is unavailable, or a wrong fix would be costly. Pick the angle that challenges what the current evidence assumes:

- **Identity:** is the process actually running the built file, version, or config you inspected?
- **Boundary:** did a caller, middleware, dependency, or transport change the value before the failing code read it?
- **Invariant:** which ordering, lifecycle, or state assumption would invalidate the current explanation if false?

If an independent read could materially help and delegation is authorized, use OpenCode's `subagent` (for example `omo/explore` for a bounded source trace) with a precise question, sanitized evidence, and clear read-only scope. Keep process changes and final judgment with the investigator. No fixed number of probes or agents is required.

Treat a second opinion as a source of falsifiable predictions, not confirmation. Run the safest decisive probe. If the gap remains, [report partial evidence](partial-runtime-evidence.md) or [ask for the decision or access needed](05-escalate.md).
