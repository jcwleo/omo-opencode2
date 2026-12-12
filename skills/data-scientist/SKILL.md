---
name: data-scientist
description: "Processes and analyzes data with available local tools, one-shots, or resident engines (DuckDB, Polars). Use for CSV/parquet/JSON analysis, group-by/join/aggregation, time series, distributions, cleaning, or plotting a dataset."
---

# Data Scientist

Use the simplest available tool that can answer the question. In OpenCode, start with the
tools already exposed or a local one-shot through `shell`. For small CSV or JSON tasks,
an installed CLI or Python's standard library may be enough. Batch related queries if
that saves re-reading the input.

Reuse a resident kernel only when the harness exposes one and interactive work benefits
from keeping data or connections alive. Use packages already available in the selected
environment. If a dependency is missing, use a suitable local alternative or ask before
installing packages, runtimes, or extensions, or upgrading anything. The optional setup
scripts check availability by default; their install flags are for approved setup only.

## Choose an engine and placement

- Use DuckDB for SQL-shaped joins, aggregations, and direct file queries; use Polars for
  DataFrame-shaped transforms or lazy streaming. Use NumPy for numerical work and an
  available plotting tool when a chart would answer the question.
- For repeated queries on data that fits comfortably in RAM, load only the relevant
  columns and rows once. For single-pass or larger-than-memory work, query in place or
  stream. When data is already remote, prefer sending the query to the data and fetching
  a small result rather than copying the full source.
- Measure actual data and resource needs when they affect the approach. For Excel files,
  use the spreadsheet workflow or a suitable export instead of assuming CSV semantics.

Report the answer and material caveats. Include row counts or timing when they help explain
a heavy operation. When delivering a chart, inspect the rendered result for readability
and correctness.

## References

- [Execution surfaces](references/execution-surfaces.md): local one-shots, resident
  sessions, and optional setup.
- [Placement](references/placement.md): sizing, spill, streaming, and remote reads.
- [Polars lane](references/polars-lane.md): lazy pipelines and DuckDB handoff.
- [Visualization](references/visualization.md): chart selection and render checks.
- [uv setup](references/uv-setup.md): optional environment setup with consent.

When its dependencies are already available, `python3 scripts/quick-query.py <file> [SQL]`
provides an ad-hoc CLI for CSV, Parquet, JSON, and NDJSON, with `--filter` and `--describe`.
Use only trusted, read-only queries on approved files. The helper executes SQL and prints
the entire result, so aggregate or limit large queries and omit sensitive columns.
