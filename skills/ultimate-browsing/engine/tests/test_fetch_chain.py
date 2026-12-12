from __future__ import annotations

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from engine.fetch_chain import fetch  # noqa: E402
from engine.result_schema import Attempt  # noqa: E402
from engine.validators import Verdict  # noqa: E402


class _Resp:
    def __init__(self, text: str = "<article>ok</article>", url: str = "https://example.com/"):
        self.text = text
        self.url = url


class _Hit:
    profile_id = "cloudflare_turnstile"
    confidence = 1.0
    signals = ["test"]


class FetchChain(unittest.TestCase):
    def test_default_fetch_does_not_start_browser_fallback(self) -> None:
        url = "https://example.com/"
        attempt = Attempt(
            phase="probe",
            executor="curl_cffi",
            url=url,
            url_transform="original",
            impersonate=None,
            referer="",
            verdict=Verdict.CHALLENGE.value,
        )
        profile = {"fallback_when_challenge": ["playwright_real_chrome"]}

        with patch("engine.fetch_chain._load_profiles", return_value={}), \
                patch("engine.fetch_chain.last_load_error", return_value=None), \
                patch("engine.fetch_chain.run_attempt", return_value=(attempt, None)), \
                patch("engine.fetch_chain.load_profile", return_value=profile), \
                patch("engine.executor.run_playwright_fallback") as browser:
            result = fetch(url, max_attempts=1)

        browser.assert_not_called()
        self.assertFalse(result.ok)

    def test_probe_success_returns_without_grid(self) -> None:
        attempt = Attempt(
            phase="probe",
            executor="curl_cffi",
            url="https://example.com",
            url_transform="original",
            impersonate="safari",
            referer="self_root",
            verdict=Verdict.WEAK_OK.value,
        )

        with patch("engine.fetch_chain._load_profiles", return_value={}), \
                patch("engine.fetch_chain.last_load_error", return_value=None), \
                patch("engine.fetch_chain.run_attempt", return_value=(attempt, _Resp())) as run_attempt:
            result = fetch("https://example.com", enable_playwright=False)

        self.assertTrue(result.ok)
        self.assertEqual(result.verdict, Verdict.WEAK_OK.value)
        self.assertEqual(len(result.trace), 1)
        self.assertEqual(run_attempt.call_count, 1)

    def test_max_attempts_stops_after_probe_before_grid(self) -> None:
        attempt = Attempt(
            phase="probe",
            executor="curl_cffi",
            url="https://example.com",
            url_transform="original",
            impersonate="safari",
            referer="self_root",
            verdict=Verdict.CHALLENGE.value,
        )

        with patch("engine.fetch_chain._load_profiles", return_value={}), \
                patch("engine.fetch_chain.last_load_error", return_value=None), \
                patch("engine.fetch_chain.run_attempt", return_value=(attempt, _Resp("blocked"))), \
                patch("engine.fetch_chain.detect", return_value=[_Hit()]), \
                patch("engine.fetch_chain.load_profile", return_value={
                    "tls_impersonate_candidates": [["chrome"]],
                    "referer_strategies": ["self_root"],
                    "url_transform_order": ["original"],
                }):
            result = fetch("https://example.com", max_attempts=1, enable_playwright=False)

        self.assertFalse(result.ok)
        self.assertEqual(len(result.trace), 1)
        self.assertEqual(result.trace[0].phase, "probe")


class BrowserProfile(unittest.TestCase):
    def test_executor_removes_a_fresh_profile_after_a_failed_run(self) -> None:
        url = "https://example.com/"
        attempt = Attempt("probe", "curl_cffi", url, "original", None, "")
        seen: list[Path] = []

        def fail_template(_template: str, args: dict[str, str | int], *, timeout: int) -> tuple[int, str, str]:
            path = Path(str(args["profileDir"]))
            self.assertTrue(path.is_dir())
            self.assertFalse(list(path.iterdir()))
            (path / "test-marker").touch()
            seen.append(path)
            return 124, "", f"timeout after {timeout}s"

        with patch("engine.fetch_chain._load_profiles", return_value={}), \
                patch("engine.fetch_chain.last_load_error", return_value=None), \
                patch("engine.fetch_chain.run_attempt", return_value=(attempt, None)), \
                patch("engine.fetch_chain.load_profile", return_value={
                    "fallback_when_challenge": ["playwright_real_chrome"],
                }), \
                patch("engine.executor._chrome_channel_available", return_value=True), \
                patch("engine.executor._run_node_template", side_effect=fail_template):
            for _ in range(2):
                result = fetch(url, max_attempts=1, enable_playwright=True)
                self.assertFalse(result.ok)

        self.assertEqual(len(set(seen)), 2)
        self.assertTrue(all(not path.exists() for path in seen))


if __name__ == "__main__":
    unittest.main()
