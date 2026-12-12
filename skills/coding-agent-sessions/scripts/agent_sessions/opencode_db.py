from __future__ import annotations

import sqlite3
from contextlib import closing
from pathlib import Path
from typing import TypeAlias

from .jsonio import as_map, parse_json_text, text
from .timeparse import unix_millis
from .types import JsonMap, Session

MAX_OPENCODE_SESSIONS = 50000
SESSION_SQL = (
    "select id, title, directory, time_created, time_updated, cost, tokens_input, tokens_output, "
    "tokens_reasoning, tokens_cache_read, tokens_cache_write, model, parent_id, agent "
    "from {table} where time_archived is null "
    f"order by time_updated desc limit {MAX_OPENCODE_SESSIONS}"
)
LEGACY_SESSION_SQL = (
    "select id, title, directory, time_created, time_updated, cost, tokens_input, tokens_output, "
    "tokens_reasoning, tokens_cache_read, tokens_cache_write, model "
    "from session where time_archived is null "
    "order by time_updated desc limit 2000"
)
SqlValue: TypeAlias = str | int | float | bytes | None
OpenCodeRow: TypeAlias = tuple[SqlValue, ...]


def db_sessions(path: Path) -> list[Session]:
    if not path.is_file():
        return []
    try:
        with closing(sqlite3.connect(f"{path.absolute().as_uri()}?mode=ro", uri=True, timeout=3)) as conn:
            rows = _session_rows(conn)
    except sqlite3.Error:
        return []
    return [_db_session(row) for row in rows]


def _session_rows(conn: sqlite3.Connection) -> list[OpenCodeRow]:
    for table in ("session_v2", "session"):
        try:
            return conn.execute(SESSION_SQL.format(table=table)).fetchall()
        except sqlite3.OperationalError:
            continue
    return conn.execute(LEGACY_SESSION_SQL).fetchall()


def _db_session(row: OpenCodeRow) -> Session:
    session_id = _row_text(row, 0) or ""
    model = as_map(parse_json_text(_row_text(row, 11) or "")) or {}
    created, updated = row[3:5]
    return Session(
        "opencode",
        session_id,
        f"opencode://{session_id}",
        _row_text(row, 2),
        unix_millis(created if isinstance(created, int) else None),
        unix_millis(updated if isinstance(updated, int) else None),
        text(model.get("providerID")),
        text(model.get("id")),
        "",
        _db_usage(row),
        _row_text(row, 12),
        _row_text(row, 13),
        title=_row_text(row, 1),
    )


def _db_usage(row: OpenCodeRow) -> JsonMap:
    usage: JsonMap = {}
    for value, key in zip(row[5:11], ("cost_total", "input", "output", "reasoning", "cacheRead", "cacheWrite")):
        if isinstance(value, int | float):
            usage[key] = value
    return usage


def _row_text(row: OpenCodeRow, index: int) -> str | None:
    value = row[index] if index < len(row) else None
    return value if isinstance(value, str) else None
