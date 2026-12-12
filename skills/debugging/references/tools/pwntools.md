# pwntools — Local binary fixture I/O

Use an existing installation only when prompt-driven stdin/stdout makes a normal process test awkward. Limit this workflow to authorized local fixtures and ordinary diagnostic input. It is not a workflow for exploit development or vulnerability reproduction.

For a known prompt-and-response fixture, wait for the prompt with a bounded timeout, send a synthetic input, and assert the expected response or exit status. If the prompt is missing, treat that as a distinct failure. Close the child through its process handle.

Use synthetic data. Avoid verbose byte logging, interactive waits in automation, or printing full output on assertion failure. Keep debugger and hardening settings unchanged. Follow [owned cleanup](../methodology/09-cleanup.md) for any local scratch helpers.
