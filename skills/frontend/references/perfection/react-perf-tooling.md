# React performance diagnosis

Load this when a trace or user-visible regression points to React rendering. Start with the project's existing browser performance tools and any existing React profiler. If the project already uses React Scan or React Doctor, use the former to investigate runtime commits and the latter to find candidates in source. Static findings and raw render counts are leads, not pass criteria.

## Isolate the slow action

- Compare the same route, input, state, and build mode before and after. Profile the load or interaction where the slowdown occurs, then correlate expensive commits with long main-thread tasks.
- Inspect why an expensive component rendered (props, state, context, or parent). Check whether it was unnecessary and costly before changing it; don't memoize everything or aim for zero extra renders.
- If collecting startup events with an existing runtime instrument, start it before the app mounts. Keep instrumented diagnosis separate from baseline measurements: render trackers and overlays add work and can skew Lighthouse or interaction numbers.

## Common causes

- **Context churn:** if provider identity changes without a meaningful value change, stabilize it or split high-churn data from stable context.
- **Unstable props:** new objects, arrays, or callbacks can defeat memoization on expensive children. Stabilize the relevant prop after measuring, not by default.
- **List identity:** use stable data keys for reordered or filtered lists rather than array indices, which can also move state to the wrong row.
- **Expensive work before it is needed:** split routes or defer heavy components outside the critical path without hiding content the user needs.
- **Effect-driven render loops:** look for derived state or unstable dependencies that schedule another update after each render; remove the feedback loop at its source.
- **Hydration mismatches:** align server and first-client markup. Check time, locale, random values, browser-only data and preferences as sources of divergence.

Recheck the measured budget in the uninstrumented build and exercise the affected task. No new React tools or CI job are required.
