from __future__ import annotations

import shutil
import subprocess
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import replace
from pathlib import Path

from .jsonio import as_map, int_value, parse_json_text, read_json, text
from .opencode_db import db_sessions
from .timeparse import unix_millis
from .transcript import env_path, existing
from .types import JsonMap, Session

MAX_OPENCODE_CLI_SESSIONS = 100
OPENCODE_TIMEOUT_SECONDS = 8


def scan_opencode(extra_roots: tuple[Path, ...], workers: int) -> list[Session]:
    data_home = env_path("XDG_DATA_HOME")
    appdata = env_path("APPDATA")
    default_roots = [
        *(path for path in (env_path("OPENCODE_HOME"),) if path is not None),
        *(path / "opencode" for path in (data_home, appdata) if path is not None),
        Path.home() / ".local" / "share" / "opencode",
        Path.home() / ".opencode",
    ]
    if extra_roots:
        sessions = [
            session for root in existing(list(extra_roots))
            for session in db_sessions(root if root.is_file() else root / "opencode.db")
        ]
        if sessions:
            return sessions
    else:
        for path in _db_paths(default_roots):
            sessions = db_sessions(path)
            if sessions:
                return sessions
        sessions = _cli_sessions()
        if sessions:
            return sessions
    roots = existing([*default_roots, *extra_roots])
    message_dirs = [message_dir for root in roots for message_dir in (root / "messages").glob("ses_*")]
    sessions: list[Session] = []
    if message_dirs:
        with ThreadPoolExecutor(max_workers=min(workers, len(message_dirs))) as pool:
            futures = [pool.submit(_file_session, message_dir.parents[1], message_dir) for message_dir in message_dirs]
            for future in as_completed(futures):
                session = future.result()
                if session is not None:
                    sessions.append(session)
    index = {item.id: item for item in _storage_sessions(roots)}
    for i, session in enumerate(sessions):
        info = index.pop(session.id, None)
        if info is not None:
            sessions[i] = replace(
                session, cwd=info.cwd or session.cwd, parent_id=info.parent_id, agent=info.agent, title=info.title
            )
    return [*sessions, *index.values()]


def _storage_sessions(roots: list[Path]) -> list[Session]:
    sessions: list[Session] = []
    for root in roots:
        for path in (root / "storage" / "session").glob("*/ses_*.json"):
            info = as_map(read_json(path))
            if info is None:
                continue
            time_info = as_map(info.get("time")) or {}
            sessions.append(
                Session(
                    "opencode",
                    text(info.get("id")) or path.stem,
                    str(path),
                    text(info.get("directory")),
                    unix_millis(int_value(time_info.get("created"))),
                    unix_millis(int_value(time_info.get("updated"))),
                    None,
                    None,
                    "",
                    {},
                    text(info.get("parentID")),
                    text(info.get("agent")),
                    title=text(info.get("title")),
                )
            )
    return sessions


def _db_paths(roots: list[Path]) -> Iterator[Path]:
    data = _opencode_text(["debug", "paths", "db"]) or _opencode_text(["db", "path"])
    reported = data.strip() if data else ""
    if reported == ":memory:":
        return
    paths = [Path(reported).expanduser()] if reported else []
    paths.extend(root / "opencode.db" for root in roots)
    yield from dict.fromkeys(paths)


def _cli_sessions() -> list[Session]:
    data = _opencode_json(["session", "list", "--format", "json", "--max-count", str(MAX_OPENCODE_CLI_SESSIONS)])
    if not isinstance(data, list):
        return []
    return [_cli_session(item) for item in data]


def _cli_session(item: JsonMap) -> Session:
    session_id = text(item.get("id")) or ""
    usage = _usage(item)
    return Session(
        "opencode",
        session_id,
        f"opencode://{session_id}",
        text(item.get("directory")),
        unix_millis(int_value(item.get("created"))),
        unix_millis(int_value(item.get("updated"))),
        None,
        None,
        "",
        usage,
        title=text(item.get("title")),
    )


def _opencode_json(args: list[str]) -> JsonMap | list[JsonMap] | None:
    data = _opencode_text(args)
    return _json_result(data) if data is not None else None


def _opencode_text(args: list[str]) -> str | None:
    binary = shutil.which("opencode")
    if binary is None:
        return None
    try:
        proc = subprocess.run(
            [binary, *args],
            check=False,
            capture_output=True,
            text=True,
            timeout=OPENCODE_TIMEOUT_SECONDS,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    if proc.returncode != 0:
        return None
    return proc.stdout


def _json_result(value: str) -> JsonMap | list[JsonMap] | None:
    data = parse_json_text(value)
    if isinstance(data, dict):
        return data
    if isinstance(data, list):
        rows = [item for item in data if isinstance(item, dict)]
        return rows
    return None


def _usage(item: JsonMap) -> JsonMap:
    usage: JsonMap = {}
    cost = item.get("cost")
    tokens = as_map(item.get("tokens"))
    if isinstance(cost, int | float):
        usage["cost_total"] = cost
    if tokens is not None:
        for key in ("input", "output", "reasoning", "cacheRead", "cacheWrite"):
            value = tokens.get(key)
            if isinstance(value, int | float):
                usage[key] = value
    return usage


def _file_session(root: Path, message_dir: Path) -> Session | None:
    messages = sorted(message_dir.glob("*.json"), key=lambda item: item.name)
    first = as_map(read_json(messages[0])) if messages else None
    if first is None:
        return None
    session_id = text(first.get("sessionID")) or message_dir.name
    model = as_map(first.get("model")) or {}
    path_info = as_map(first.get("path")) or {}
    stamps = [_message_millis(path) for path in messages]
    known = [stamp for stamp in stamps if stamp is not None]
    first_prompt, last_prompt = _prompt_edges(root, session_id, messages)
    return Session(
        "opencode",
        session_id,
        str(message_dir),
        text(path_info.get("cwd")),
        unix_millis(min(known) if known else None),
        unix_millis(max(known) if known else None),
        text(model.get("providerID")),
        text(model.get("modelID")),
        first_prompt,
        {"message_count": len(messages)},
        last_user_message=last_prompt,
    )


def _prompt_edges(root: Path, session_id: str, messages: list[Path]) -> tuple[str, str]:
    first_prompt = ""
    last_prompt = ""
    for path in messages:
        data = as_map(read_json(path))
        if data is None or data.get("role") != "user" or data.get("synthetic") is True or data.get("summary") is True:
            continue
        message_id = text(data.get("id"))
        if not message_id:
            continue
        parts: list[str] = []
        for part in sorted((root / "parts" / message_id).glob("*.json")):
            part_data = as_map(read_json(part))
            if (
                part_data is not None
                and part_data.get("sessionID") == session_id
                and part_data.get("type") in (None, "text")
                and part_data.get("synthetic") is not True
                and part_data.get("ignored") is not True
            ):
                value = text(part_data.get("text"))
                if value:
                    parts.append(value)
        if parts:
            prompt = "\n".join(parts)
            first_prompt = first_prompt or prompt
            last_prompt = prompt
    return first_prompt, last_prompt


def _message_millis(path: Path) -> int | None:
    data = as_map(read_json(path))
    time_data = as_map(data.get("time")) if data is not None else None
    return int_value(time_data.get("created")) if time_data is not None else None
