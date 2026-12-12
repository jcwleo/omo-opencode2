# Logging

Logs are useful when someone can act on them or reconstruct what happened. Start with the repository's logger, wrapper, levels, fields, and error serialization. Do not bypass a designated logger with a print or add a second logging stack. In a library or small script that does not log, respect that choice. User-facing CLI output is not an operational log.

## Choose events and levels for their consumers

Log where there is enough context to explain a decision or outcome: a job changes state, a retry or fallback is chosen, or a request fails. Lower layers that only propagate an error should not log it again. At the handling boundary, a response, exit status, or error event tells the caller what happened; it does not replace an operational log when operators need to know. Use the existing middleware or ownership conventions to avoid duplicate reporting.

| Level | Typical use |
|---|---|
| `error` | An unexpected operational failure that needs investigation or alerting under the project's policy |
| `warn` | A meaningful anomaly, degraded path, or fallback an operator should be able to find |
| `info` | An operational milestone needed to reconstruct the normal timeline |
| `debug` | Detail useful for diagnosis, subject to the project's volume and privacy controls |

A routine validation response or missing item normally does not need an error log. Follow the service's policy for security events and avoid turning routine traffic or probes into alert noise. Remove temporary diagnostic prints; keep a permanent event only if it serves an ongoing need.

## Make each event usable

- Use a stable message or event name and put varying values in structured fields. Prefer `payment.retry` with an attempt field over interpolated text or `Step 3`.
- Include the existing request, trace, or job identifier where appropriate. Use the logger's expected error field so approved details such as type and stack survive serialization.
- Keep credentials, tokens, cookies, private payloads, and sensitive URL parameters out of messages and fields. Do not copy prompts, model responses, or tool output into routine logs. Use approved tracing, access controls, and retention rules when payload capture is explicitly needed.
- Pass bounded, serializable data. If the sink can fail, use the project's fallback or failure policy instead of per-call recursive logging or silently swallowing a failure. Logging should not break ordinary application flow; required audit events may have a different contract.

## When logger setup is in scope

Configure format, levels, and sinks in one place, keeping call sites independent of environment. A service might use readable local output and structured production output through the same interface. Use the existing logging stack if present, and choose only what a new project needs. When changing error formatting or redaction, check a representative error through the configured formatter to see what operators will actually receive and what stays private.
