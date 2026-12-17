#!/usr/bin/env python3
"""Fail on TypeScript diagnostics in the Claude Code mod.

``claude plugin validate`` type-checks hooks/ but reports TypeScript errors as
warnings and exits 0, so an API change in a new Claude Code release goes
unnoticed. ``--strict`` also fails on unrelated warnings, such as a missing icon.

Usage:
    python3 scripts/check_mod_types.py [PLUGIN_DIR]   # default: this plugin

Exit codes: 0 no TypeScript diagnostics, 1 diagnostics found, 2 the check could
not be made (no ``claude``, validation failed, or an unreadable report).
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

KIT = Path(__file__).resolve().parent.parent
TS_CODE = re.compile(r"\bTS\d{4,}\b")


def type_errors(report: dict[str, Any]) -> list[str]:
    """TypeScript diagnostics in a ``validate --json`` report.

    Raises when the report doesn't show that the hooks module was read: an
    unknown report shape must not pass as "no errors".
    """
    files = report["contents"]
    if not any(entry["modules"] for entry in files):
        raise ValueError("the report lists no hooks module")
    return [
        f"{entry['file']}: {item['path']}: {item['message']}"
        for entry in files
        for item in [*entry["errors"], *entry["warnings"]]
        if TS_CODE.search(item["message"])
    ]


def main() -> int:
    plugin = sys.argv[1] if len(sys.argv) > 1 else str(KIT)
    try:
        result = subprocess.run(
            ["claude", "plugin", "validate", plugin, "--json"], capture_output=True, text=True
        )
        report = json.loads(result.stdout)
        errors = type_errors(report)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print(f"could not check the mod's types: {exc!r}", file=sys.stderr)
        return 2
    for error in errors:
        print(error, file=sys.stderr)
    if errors:
        print(f"{len(errors)} TypeScript error(s) in the mod", file=sys.stderr)
        return 1
    if result.returncode != 0:
        print(f"claude plugin validate exited {result.returncode}:\n{result.stdout}", file=sys.stderr)
        return 2
    print("no TypeScript errors in the mod")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
