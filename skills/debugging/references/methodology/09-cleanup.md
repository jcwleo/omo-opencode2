# Owned cleanup

Undo temporary changes whether the investigation succeeds or stalls. Review touched paths against the starting state, including pre-existing edits. Remove only your instrumentation or trial-change hunks, keeping the intended fix, regression test, and unrelated changes. Never restore a whole file to clean up a hunk.

- Close the debugger, browser, or profiler using the handle you opened. Detach from borrowed processes without terminating them. Stop only processes or sessions you started, by the recorded handle or exact PID after rechecking identity. Don't kill by name or assume every listener on a debug port is yours.
- Remove only exact paths you created and verified, such as an output within your private scratch directory. No wildcard sweeps, shared caches, shared report directories, or core-dump sweeps. Preserve requested evidence. If ownership is unclear, leave it in place and report it.
- Scope settings and environment overrides to the launched process. If you changed a value you own, restore its exact prior state; don't unset or reset inherited settings on assumption.

Review the affected hunks and owned resources for leftover probes or listeners. Report the mechanism, the relevant before/after evidence, and any remaining limitation without pasting raw logs or imposing a fixed report template.
