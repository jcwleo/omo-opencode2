# Network and trace evidence for owned QA

Use the DOM for ordinary browsing. For QA on a target you control, record only the evidence
needed for the test. Do not discover or replay private endpoints, capture credentials or
session state, or record traffic from a user's attached session.

`createTrace(page, { dir })` can capture screenshots, network events and console output.
Use it only with synthetic data in the owned profile, stop it in `finally`, and keep any
retained evidence in the task's output location. Treat captured bodies, headers, URLs and
screenshots as potentially sensitive. Clean up task-owned captures that are not needed.
