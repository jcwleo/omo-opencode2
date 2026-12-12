# Confirm the mechanism and lock in the fix

Connect the observed state to the symptom through the relevant callers and state transitions. When safe, change only the suspected causal condition in an isolated run and compare the same repro with and without it. A guard or retry may hide the symptom without proving the cause. If a decisive contrast is unsafe or unavailable, state exactly what the available [evidence](partial-runtime-evidence.md) supports.

Find the test that owns the behavior at the appropriate boundary:

- If it already fails for this defect, use it as the before-fix proof.
- If it covers the path but passes, add the failing case there. If none exists and a specific regression would otherwise go uncaught, add one following project conventions.
- If a durable test is impractical, keep a safe, repeatable before/after procedure and explain what it covers.

Check that the failure has the expected signature, then apply the smallest change that fixes the mechanism. Re-run that case and the affected package checks appropriate to the risk. A successful compile or an unrelated passing test is not proof. Where the original entry point exercises a distinct risk, [verify it there](08-qa.md).

Investigate new failures; don't weaken tests to get green. Remove temporary probes by hunk. Keep a durable, non-sensitive diagnostic only if it serves a clear ongoing consumer and fits the project and task scope.
