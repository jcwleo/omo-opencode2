# OpenCode Session Stores

## Fast path

Use the finder for scoped metadata lookup. It opens the SQLite index read-only
and does not read message bodies from it:

```bash
python3 scripts/find-agent-sessions.py list --platform opencode --cwd /path/to/project
python3 scripts/find-agent-sessions.py read <full-session-id> --platform opencode --cwd /path/to/project
```

OpenCode 2 reports its database path through `opencode debug paths db`; `opencode db path`
is a legacy fallback only. To check the schema without reading session records:

```bash
db="$(opencode debug paths db)"
sqlite3 -readonly "$db" 'PRAGMA table_info(session_v2);'
```

Without a path from the CLI, the finder probes known data roots, including
`$XDG_DATA_HOME/opencode/opencode.db` and `~/.local/share/opencode/opencode.db`.
Use `--root` with a database file or a data directory containing `opencode.db`
for a nonstandard store. The finder reads `session_v2` first and supports older
databases with `session`. For V2, `directory` supplies cwd, the `cost` and
`tokens_*` columns supply usage, and the JSON `model` uses `providerID` and `id`.

SQLite, CLI, and legacy session-index titles are discoverable as `title`, not as user
prompts. A read resolved from this index can return a session locator and child metadata
without message bodies; inspect the selected session's actual transcript for message claims.

When the SQLite index yields no sessions, the default lookup can fall back to
the legacy `opencode session list --format json --max-count 100` and then to
file stores. An explicit `--root` probes the supplied database files or directories,
then uses the legacy file fallback if needed.

## Subagent (child) sessions

Child sessions are ordinary rows in `session_v2` (or `session` for older databases):

- `parent_id` links to the parent session (`NULL` for main sessions).
- `agent` is the recorded agent name, when present.
- `title` is index metadata, not the delegated prompt.

In the file store, the same linkage is the `parentID` field of `storage/session/<project-hash>/ses_*.json` info files. The finder surfaces children with `parent_id` + `agent` set; `get <parent-id>` lists them under `subagents`.

## File fallback

Observed OpenCode layouts vary by version:

- `~/.opencode/messages/ses_*/*.json`: message metadata.
- `~/.opencode/parts/msg_*/*.json`: message parts, including text and synthetic compaction context.
- `~/.opencode/sessions/**`: newer session indexes or compatibility storage.
- `~/.local/share/opencode/storage/session/<project-hash>/ses_*.json`: session info files (`id`, `parentID`, `title`, `directory`, `time.created/updated`) — sibling `storage/message/` and `storage/part/` (singular) dirs hold content.
- `~/.local/share/opencode/storage/**`: older or Linux/XDG storage, often with session/message JSON or SQLite-backed data.

Message metadata usually contains `sessionID`, `role`, `time.created`, `agent`, `model.providerID`, `model.modelID`, and `path.cwd`. Text content may live in `parts/<message-id>/*.json`.

When answering from OpenCode, join messages to parts by `messageID` and order by `time.created` or part time. Compaction injections are useful for continuity but should be labeled as synthetic.
