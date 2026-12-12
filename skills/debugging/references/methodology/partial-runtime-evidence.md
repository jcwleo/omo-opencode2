# Partial runtime evidence

When the real operation depends on unavailable credentials, hardware, network access, or quota, isolate the part you can observe safely. Do not work around a permission denial or substitute a mock that simply returns the answer you are trying to prove.

| Evidence | What it can support |
|---|---|
| Targeted pre-send or post-receive metadata from a local run with synthetic data | The observed branch, parameter shape, status, or count. Not the complete wire exchange. |
| An application-supported local test endpoint or fixture | Behavior of the actual code path against the fixture. Not the remote service's behavior or production side effects. |
| Build identification and static trace corroborated by safe runtime behavior | That the inspected build and path match the observed case. Not execution of an unobserved branch. |
| A contrastive run with an available input | Behavior of the shared path, if you can establish which parts are shared. Not the blocked variant itself. |
| Already-authorized status or counters | That an event was reported, not the full request, response, or resulting state. |
| Code reading alone | An inference to label as unverified at runtime. |

Prefer independent observations when a claim has material consequences. Two lines from the same log are not independent. Name the specific claim, the evidence and source, the missing step, and the condition under which it could be checked. Don't log request bodies, auth headers, tokens, raw user data, or entire environment/config values. Do not change system proxy or trust settings to collect evidence.

For a high-impact extraction or audit, an optional independent review can challenge unsupported claims against the evidence already collected. It cannot turn inference into a runtime result. Apply [owned cleanup](09-cleanup.md) to local fixtures and artifacts.
