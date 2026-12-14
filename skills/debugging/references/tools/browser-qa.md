# Browser QA

Use a rendered browser for a browser-visible failure. Use `omo-browser` to launch an isolated, task-owned session with synthetic data and a dedicated scratch path. If the bug requires user state, follow that skill's authorized attached workflow or use a test fixture. Never copy a profile or cookies. Do not install or download a managed browser automatically.

- Exercise the exact interaction and assert its visible result: a role, name, state, route, or value. A screenshot alone does not establish that the right action succeeded.
- Re-read element references after navigation or a DOM change. Wait for the relevant state instead of sleeping. If a response matters, subscribe before triggering the action and check only non-sensitive metadata such as status.
- Match viewport and headed/headless mode to the reported failure. A headless run does not establish desktop-specific permission or window behavior.
- Save screenshots only when needed and only from sanitized test data. Avoid raw console logs, full traces, HARs, request bodies, headers, and browser storage.

Close the session using its own handle even on failure, then apply [owned cleanup](../methodology/09-cleanup.md) to its temporary paths and any fixture server you started.
