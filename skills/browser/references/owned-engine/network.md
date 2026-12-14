# Network and trace evidence for owned QA

Use the DOM for ordinary browsing. For QA on a target you control, record only the evidence
needed for the test. Do not discover or replay private endpoints, capture credentials or
session state, or record traffic from a user's attached session.

For DevTools diagnostics, reproduce in the isolated `connectPipe` browser. No extension
or user profile is required. Resolve `const sid = await page.resolveSessionId()` and enable
only the domain needed with `page.cdp.send("Runtime.enable", {}, sid)` or `Network.enable`.
Await enablement, then subscribe with `page.cdp.on` before navigation or the triggering action:

- `Runtime.consoleAPICalled`: check the level and the expected, non-sensitive marker.
- `Network.responseReceived`: match the expected request and check `response.status`.

Filter each callback by `meta.sessionId === sid`, bound the wait, and call the returned
unsubscribe function in `finally`. Do not dump raw events. This observes a reproduction,
not the history of an unrelated open tab.

`createTrace(page, { dir })` can capture screenshots, network events and console output.
Use it only with synthetic data in the owned profile, stop it in `finally`, and keep any
retained evidence in the task's output location. Treat captured bodies, headers, URLs and
screenshots as potentially sensitive. Clean up task-owned captures that are not needed.
