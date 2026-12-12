# Execution surfaces

## OpenCode: use what's already available

Start with an exposed data tool, an installed CLI, or a local `shell` one-shot. For a
small CSV or JSON, consider Python's standard library before a package-heavy workflow.
For SQL or DataFrame work, use an interpreter that can already import the required modules:

```bash
python3 -c "import duckdb; print(duckdb.sql(\"SELECT count(*) FROM 'data.csv'\").fetchall())"
python3 scripts/quick-query.py data.csv "SELECT count(*) FROM data"
```

Batch related questions in one process. Use a short script when shell quoting becomes
awkward. The bundled CLI has its own package requirements; it is not a bootstrap step.

## Resident kernels, when exposed

Use a resident connection or lazy pipeline for repeated queries when a kernel is actually
present. Import packages already available to that kernel first. If dependencies were
previously set up in the skill cache, the lookup scripts print the import path on stdout:

```bash
bash scripts/ensure-js-deps.sh
bash scripts/ensure-py-deps.sh /path/to/kernel/python
```

Add `--install` as the first argument only after the user approves installing the missing
packages into that cache. The Python helper takes the kernel interpreter (`sys.executable`)
as its optional remaining argument; add its printed directory to `sys.path` if needed.
For JavaScript, dynamically import the printed path and reuse the connection:

```js
const { DuckDBInstance } = await import("<printed path>");
const db = await DuckDBInstance.create(":memory:");
const conn = await db.connect();
const reader = await conn.runAndReadAll("SELECT category, SUM(v) AS total FROM 'data.csv' GROUP BY 1");
reader.getRowObjects();
```

Convert BigInt values before JSON serialization. For Python, `duckdb.sql(...).pl()` needs
the Arrow handoff; fetch plain values with `.fetchall()` when sufficient.

## Optional uv isolation

When an isolated one-shot is useful and the user approves any environment provisioning,
`uv run --with duckdb python -c "<code>"` can resolve and install the requested dependency.
Likewise, `uv run --script scripts/quick-query.py <file> [SQL]` can provision the script's
declared dependencies. Neither is a default probe: uv may download packages or Python
and write to its cache. If uv itself is missing, see [uv setup](uv-setup.md).
