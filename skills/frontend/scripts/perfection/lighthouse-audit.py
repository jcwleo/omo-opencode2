#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import TypeGuard
from urllib.parse import urlsplit

CATEGORIES = ("performance", "accessibility", "best-practices", "seo")
decode_json: Callable[[str], object] = json.loads


def is_report_object(value: object) -> TypeGuard[Mapping[object, object]]:
    return isinstance(value, dict)


def category_scores(report: object) -> dict[str, int]:
    if not is_report_object(report):
        raise ValueError("expected a JSON report object")
    if report.get("runtimeError"):
        raise ValueError(f"Lighthouse reported a runtime error: {report['runtimeError']}")
    categories = report.get("categories")
    if not is_report_object(categories):
        raise ValueError("report has no categories")
    scores: dict[str, int] = {}
    for name in CATEGORIES:
        category = categories.get(name)
        score = category.get("score") if is_report_object(category) else None
        if isinstance(score, bool) or not isinstance(score, (int, float)):
            raise ValueError(f"missing numeric score for {name}")
        if not 0 <= score <= 1:
            raise ValueError(f"invalid score for {name}: {score}")
        scores[name] = round(score * 100)
    return scores


class AuditArgs(argparse.Namespace):
    url: str = ""
    threshold: int | None = None
    desktop_only: bool = False
    mobile_only: bool = False


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Report scores with Lighthouse already installed in the project or on PATH.",
    )
    _ = parser.add_argument("url", help="HTTP(S) URL to audit")
    _ = parser.add_argument(
        "--threshold", "-t", type=int, metavar="0–100",
        help="optional minimum score for each reported category",
    )
    presets = parser.add_mutually_exclusive_group()
    _ = presets.add_argument("--desktop-only", action="store_true", help="skip mobile")
    _ = presets.add_argument("--mobile-only", action="store_true", help="skip desktop")
    args = parser.parse_args(namespace=AuditArgs())

    try:
        url = urlsplit(args.url)
    except ValueError as error:
        parser.error(f"invalid URL: {error}")
    if url.scheme not in ("http", "https") or not url.hostname:
        parser.error("URL must be an absolute HTTP(S) URL")
    if args.threshold is not None and not 0 <= args.threshold <= 100:
        parser.error("--threshold must be between 0 and 100")

    local_bin = Path.cwd() / "node_modules" / ".bin"
    lighthouse = shutil.which("lighthouse", path=os.fspath(local_bin)) or shutil.which("lighthouse")
    if lighthouse is None:
        parser.exit(
            2,
            "Lighthouse not found in this project's node_modules/.bin or on PATH.\n"
            + "Use an existing audit tool or provide an installed Lighthouse executable.\n",
        )

    failed = False
    for preset in ("mobile", "desktop"):
        if (preset == "mobile" and args.desktop_only) or (preset == "desktop" and args.mobile_only):
            continue
        command = [lighthouse, args.url, "--quiet", "--output=json", "--output-path=stdout"]
        if preset == "desktop":
            command.append("--preset=desktop")
        try:
            result = subprocess.run(command, capture_output=True, text=True, timeout=120, check=False)
            if result.returncode != 0:
                parser.exit(
                    2,
                    f"Lighthouse ({preset}) exited with {result.returncode}: {result.stderr.strip()}\n",
                )
            scores = category_scores(decode_json(result.stdout))
        except (OSError, subprocess.TimeoutExpired, ValueError) as error:
            parser.exit(2, f"Lighthouse ({preset}) could not produce scores: {error}\n")

        print(f"Lighthouse ({preset}):")
        for name, score in scores.items():
            below_threshold = args.threshold is not None and score < args.threshold
            status = f" (below {args.threshold})" if below_threshold else ""
            print(f"  {name}: {score}{status}")
            failed |= below_threshold
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
