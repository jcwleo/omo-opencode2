from __future__ import annotations

import json
import sqlite3
import subprocess
import sys
import unittest
from contextlib import closing
from functools import cached_property
from pathlib import Path
from tempfile import TemporaryDirectory

FINDER = Path(__file__).resolve().parents[1] / "find-agent-sessions.py"


class SessionLookupTests(unittest.TestCase):
    @cached_property
    def home(self) -> Path:
        return Path(self.enterContext(TemporaryDirectory()))

    def run_finder(self, *args: str) -> str:
        result = subprocess.run(
            [sys.executable, "-B", str(FINDER), *args],
            cwd=self.home,
            env={
                "HOME": str(self.home), "PATH": str(self.home / "bin"), "XDG_DATA_HOME": str(self.home / "data?#"),
            },
            capture_output=True,
            check=True,
            text=True,
        )
        return result.stdout

    def write_claude(
        self, session_id: str, workspace: str, *extra_events: dict[str, object],
    ) -> None:
        path = self.home / ".claude" / "projects" / workspace / f"{session_id}.jsonl"
        path.parent.mkdir(parents=True, exist_ok=True)
        event = {
            "type": "user", "sessionId": session_id, "cwd": f"/fixture/{workspace}",
            "message": {"role": "user", "content": f"private fixture message for {session_id}"},
        }
        path.write_text(
            "".join(f"{json.dumps(row)}\n" for row in (event, *extra_events)),
            encoding="utf-8",
        )

    def test_ambiguous_prefix_returns_candidate_metadata_only(self) -> None:
        self.write_claude("shared-1", "alpha")
        self.write_claude("shared-2", "beta")

        stdout = self.run_finder("read", "shared", "--platform", "claude")

        payload = json.loads(stdout)
        self.assertEqual(payload["results"], [])
        self.assertEqual([row["id"] for row in payload["ambiguous"][0]["candidates"]], ["shared-1", "shared-2"])
        self.assertNotIn("private fixture message", stdout)

    def test_exact_id_wins_over_longer_prefix_matches(self) -> None:
        self.write_claude("shared", "alpha")
        self.write_claude("shared-longer", "alpha")

        payload = json.loads(self.run_finder("get", "shared", "--platform", "claude"))

        self.assertEqual([row["session"]["id"] for row in payload["results"]], ["shared"])
        self.assertNotIn("ambiguous", payload)

    def test_workspace_disambiguates_unique_prefix(self) -> None:
        self.write_claude("shared-1", "alpha")
        self.write_claude("shared-2", "beta")

        payload = json.loads(self.run_finder("read", "shared", "--platform", "claude", "--cwd", "/fixture/beta"))

        self.assertEqual([row["session"]["id"] for row in payload["results"]], ["shared-2"])

    def test_synthetic_summary_remains_an_event_but_not_a_prompt(self) -> None:
        self.write_claude(
            "fixture", "alpha",
            {"type": "user", "isCompactSummary": True, "message": {"role": "user", "content": "synthetic summary"}},
        )

        payload = json.loads(self.run_finder("read", "fixture", "--platform", "claude"))

        result = payload["results"][0]
        self.assertTrue(result["events"][-1]["isCompactSummary"])
        self.assertEqual(result["prompts"]["last_user_message"], "private fixture message for fixture")
        self.assertEqual(result["prompt_source"], "transcript")

    def write_opencode_db(self) -> None:
        path = self.home / ".local" / "share" / "opencode" / "opencode.db"
        path.parent.mkdir(parents=True)
        with closing(sqlite3.connect(path)) as conn, conn:
            conn.execute(
                "CREATE TABLE session (id, title, directory, time_created, time_updated, "
                "cost, tokens_input, tokens_output, tokens_reasoning, tokens_cache_read, "
                "tokens_cache_write, model, parent_id, agent, time_archived)"
            )
            conn.execute(
                "INSERT INTO session (id, title, directory) VALUES (?, ?, ?)",
                ("ses_fixture", "indexed task title", "/fixture/alpha"),
            )

    def test_opencode_db_title_remains_searchable_as_metadata(self) -> None:
        self.write_opencode_db()

        payload = json.loads(self.run_finder("find", "indexed task", "--platform", "opencode"))

        result = payload["results"][0]
        self.assertEqual(result["title"], "indexed task title")
        self.assertEqual([reason["field"] for reason in result["match_reasons"]], ["title"])
        self.assertEqual(result["first_user_message"], "")

    def test_opencode_index_read_does_not_synthesize_a_user_event(self) -> None:
        self.write_opencode_db()

        payload = json.loads(self.run_finder("read", "ses_fixture", "--platform", "opencode"))

        result = payload["results"][0]
        self.assertEqual(result["events"], [])
        self.assertEqual(result["prompts"], {"first_user_message": "", "last_user_message": ""})
        self.assertIsNone(result["prompt_source"])

    def write_opencode_v2_db(self) -> Path:
        path = self.home / "data?#" / "opencode" / "opencode.db"
        path.parent.mkdir(parents=True)
        with closing(sqlite3.connect(path)) as conn, conn:
            conn.execute(
                "CREATE TABLE session_v2 (id TEXT PRIMARY KEY, parent_id TEXT, directory TEXT NOT NULL, "
                "path TEXT, title TEXT, cost REAL NOT NULL DEFAULT 0, tokens_input INTEGER NOT NULL DEFAULT 0, "
                "tokens_output INTEGER NOT NULL DEFAULT 0, tokens_reasoning INTEGER NOT NULL DEFAULT 0, "
                "tokens_cache_read INTEGER NOT NULL DEFAULT 0, tokens_cache_write INTEGER NOT NULL DEFAULT 0, "
                "agent TEXT, model TEXT, time_created INTEGER NOT NULL, time_updated INTEGER NOT NULL, "
                "time_archived INTEGER)"
            )
            conn.executemany(
                "INSERT INTO session_v2 (id, parent_id, directory, path, title, cost, tokens_input, "
                "agent, model, time_created, time_updated) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?)",
                [
                    ("ses_shared", None, "/fixture/alpha", "parent index", 0, 0, "main",
                     '{"providerID":"fixture-provider","id":"fixture-large"}', 1700000000000, 1700000000000),
                    ("ses_shared_child", "ses_shared", "/fixture/beta", "delegated index", 0.25, 90, "explore",
                     '{"providerID":"fixture-provider","id":"fixture-small","variant":"low"}',
                     1700000001000, 1700000001000),
                ],
            )
        return path

    def test_opencode_v2_parent_read_prefers_exact_id_and_reports_child_metadata(self) -> None:
        self.write_opencode_v2_db()

        payload = json.loads(self.run_finder("read", "ses_shared", "--platform", "opencode"))

        self.assertNotIn("ambiguous", payload)
        self.assertEqual([row["session"]["id"] for row in payload["results"]], ["ses_shared"])
        result = payload["results"][0]
        self.assertEqual(result["session"]["subagent_count"], 1)
        self.assertEqual(result["events"], [])
        self.assertEqual(result["prompts"], {"first_user_message": "", "last_user_message": ""})
        self.assertIsNone(result["prompt_source"])
        child, = result["subagents"]
        self.assertEqual((child["id"], child["parent_id"], child["agent"]), ("ses_shared_child", "ses_shared", "explore"))
        self.assertEqual((child["title"], child["cwd"]), ("delegated index", "/fixture/beta"))
        self.assertEqual((child["provider"], child["model"]), ("fixture-provider", "fixture-small"))
        self.assertEqual(child["usage"], {
            "cost_total": 0.25, "input": 90, "output": 0, "reasoning": 0, "cacheRead": 0, "cacheWrite": 0,
        })

    def test_opencode_v2_read_excludes_exact_id_outside_cwd_scope(self) -> None:
        db = self.write_opencode_v2_db().rename(self.home / "export.db")

        payload = json.loads(self.run_finder(
            "get", "ses_shared", "--platform", "opencode", "--root", str(db), "--cwd", "/fixture/beta",
        ))

        self.assertEqual([row["session"]["id"] for row in payload["results"]], ["ses_shared_child"])

    def test_opencode_v2_ambiguous_read_only_returns_candidate_locators(self) -> None:
        self.write_opencode_v2_db()

        payload = json.loads(self.run_finder("read", "ses_sh", "--platform", "opencode"))

        self.assertEqual(payload["results"], [])
        self.assertEqual(payload["ambiguous"], [{
            "query": "ses_sh",
            "candidates": [
                {"platform": "opencode", "id": session_id, "path": f"opencode://{session_id}", "cwd": cwd}
                for session_id, cwd in (("ses_shared", "/fixture/alpha"), ("ses_shared_child", "/fixture/beta"))
            ],
        }])

    def test_opencode_v2_model_filter_can_select_child_title_match(self) -> None:
        self.write_opencode_v2_db()

        payload = json.loads(self.run_finder(
            "find", "index", "--platform", "opencode", "--include-subagents", "--model", "TURE-SMALL",
        ))

        self.assertEqual([row["id"] for row in payload["results"]], ["ses_shared_child"])
        self.assertEqual([reason["field"] for reason in payload["results"][0]["match_reasons"]], ["title"])

    def write_opencode_command(self, script: str) -> None:
        binary = self.home / "bin" / "opencode"
        binary.parent.mkdir()
        binary.write_text(f"#!/bin/sh\n{script}\n", encoding="utf-8")
        binary.chmod(0o700)

    def test_opencode_v2_uses_debug_paths_for_nonstandard_database(self) -> None:
        self.write_opencode_v2_db().rename(self.home / "channel.db")
        self.write_opencode_command(
            '[ "$*" = "debug paths db" ] || exit 1\n'
            'printf "%s\\n" "$HOME/channel.db"',
        )

        payload = json.loads(self.run_finder("list", "--platform", "opencode"))

        self.assertEqual([row["id"] for row in payload["results"]], ["ses_shared"])
        self.assertEqual(payload["results"][0]["subagent_count"], 1)

    def test_opencode_legacy_cli_lists_metadata_without_database(self) -> None:
        self.write_opencode_command(
            '[ "$*" = "session list --format json --max-count 100" ] || exit 1\n'
            "printf '%s\\n' '[{\"id\":\"ses_cli\",\"title\":\"legacy CLI index\"}]'",
        )

        payload = json.loads(self.run_finder("read", "ses_cli", "--platform", "opencode"))

        self.assertEqual(payload["results"][0]["session"]["title"], "legacy CLI index")
        self.assertEqual(payload["results"][0]["events"], [])

    def test_opencode_file_previews_exclude_synthetic_parts_and_keep_index_title(self) -> None:
        root = self.home / "export"
        records = {
            "storage/session/project/ses_fixture.json": {"title": "legacy title", "directory": "/fixture/alpha"},
            "messages/ses_fixture/msg_1.json": {"id": "msg_1", "role": "user"},
            "parts/msg_1/1.json": {"sessionID": "ses_fixture", "type": "text", "text": "human text"},
            "parts/msg_1/2.json": {
                "sessionID": "ses_fixture", "type": "text", "synthetic": True, "text": "synthetic text",
            },
        }
        for relative_path, record in records.items():
            path = root / relative_path
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(record), encoding="utf-8")

        payload = json.loads(self.run_finder("read", "ses_fixture", "--platform", "opencode", "--root", str(root)))

        result = payload["results"][0]
        self.assertEqual(result["session"]["title"], "legacy title")
        self.assertEqual(result["prompts"], {"first_user_message": "human text", "last_user_message": "human text"})
        self.assertEqual(result["prompt_source"], "scanner_preview")
        self.assertEqual(result["events"], [])


if __name__ == "__main__":
    unittest.main()
