# Distinguishing evidence

Start with the plausible cause suggested by the failure. State what you expect to see if it is true and what would refute it. Add alternatives when they change the probe: wrong build or process, configuration at the wrong lifecycle point, caller/callee contract, async ordering, stale shared state, or a swallowed error.

Prefer a targeted assertion, sanitized log field, or bounded debugger query at the decision point. `messages.length=0` at a named breakpoint is evidence; “messages seemed empty” is not. Record the source and the relevant, non-sensitive observation; distinguish the finding from the proposed explanation.

## Live state and recovery

A stopped thread or frame is a snapshot. Before continuing, stepping, evaluating an expression with side effects, or changing a breakpoint, check the current target, thread state, and stop reason. If the state moved, discard the stale plan.

| Signal | Next probe |
|---|---|
| Adapter fails to start | Verify executable and launch mode; use an available fallback if it is missing. |
| Breakpoint remains unverified | Compare the debugger-resolved source path and loaded build; check symbols and optimization. |
| Attach refused | Verify PID and permissions. Stop on a permission denial; use evidence that does not require the denied action. |
| No stop event | Check whether execution reached the code and whether the target is still running. Pause only an authorized target when the impact is acceptable. |
| Target exits | Capture the relevant exit status, signal, or sanitized crash location before restarting. |

Independent local reads and non-interfering probes can run in parallel. Do not share a live debugger session between investigators. See [reframing](04-oracle-triple.md) when more of the same evidence will not settle the issue.
