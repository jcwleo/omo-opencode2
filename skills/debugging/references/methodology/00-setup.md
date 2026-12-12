# Environment and safe setup

- Find the actual launcher in the project manifest or run configuration. Wrappers and watchers can change flag handling, restart a process, or serve a different build than the one you read.
- Check version, executable identity, symbols/source maps, and whether required configuration is present without printing its values. Find the existing failing test or shortest safe reproduction.
- Use a fresh local instance and an available loopback port when possible. A busy port is evidence, not permission to stop its owner. Before attaching, confirm the target's identity and your authorization.
- Bound inspection to what can distinguish the cause: e.g. `bt 10` instead of a full backtrace, a single variable rather than all locals, or a small byte range of a synthetic buffer rather than a memory dump.
- If the work creates artifacts, keep enough information to undo it: your temporary hunks, exact scratch paths, and the identities of processes or sessions you started. For a longer investigation optional notes in a private, task-owned scratch directory can help. No repository journal or ignore-file edit is required.

Use process-local overrides and available tooling. If an observation requires a new install, elevated privileges, or a shared setting change, use a less invasive source or report the blocker. See [owned cleanup](09-cleanup.md).
