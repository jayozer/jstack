from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "check_mod_types.py"


def report(*warnings: str, errors: tuple[str, ...] = ()) -> str:
    def items(messages):
        return [{"path": "line 1, column 1", "message": m, "code": None} for m in messages]

    return json.dumps({"success": True, "contents": [
        {"file": "hooks/hooks.json", "errors": [], "warnings": [], "modules": [{"module": "./register.tsx"}]},
        {"file": "hooks/register.tsx", "errors": items(errors), "warnings": items(warnings), "modules": []},
    ]})


class CheckModTypesTests(unittest.TestCase):
    """The script against a stand-in ``claude`` that prints a saved report."""

    def run_check(self, stdout: str, exit_code: int = 0) -> subprocess.CompletedProcess[str]:
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "report").write_text(stdout)
            claude = Path(tmp) / "claude"
            claude.write_text(f'#!/bin/sh\ncat "{tmp}/report"\nexit {exit_code}\n')
            claude.chmod(0o755)
            return subprocess.run([sys.executable, str(SCRIPT)], capture_output=True, text=True,
                                  env={**os.environ, "PATH": f"{tmp}:{os.environ['PATH']}"})

    def test_typescript_diagnostics_fail_wherever_they_are_listed(self) -> None:
        for body in (report("error TS2367: no overlap"), report(errors=("error TS2698: spread",))):
            result = self.run_check(body)
            self.assertEqual(result.returncode, 1, result.stderr)
            self.assertIn("hooks/register.tsx: line 1, column 1: error TS", result.stderr)

    def test_unrelated_warnings_pass(self) -> None:
        result = self.run_check(report("No icon found in the plugin."))
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_unreadable_reports_fail(self) -> None:
        for body in ("", "Validation passed", "[]", "{}", '{"contents": []}', '{"contents": [{}]}'):
            with self.subTest(body=body):
                self.assertEqual(self.run_check(body).returncode, 2)

    def test_failed_validation_fails(self) -> None:
        self.assertEqual(self.run_check(report(), exit_code=1).returncode, 2)


if __name__ == "__main__":
    unittest.main()
