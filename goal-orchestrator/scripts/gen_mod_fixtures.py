#!/usr/bin/env python3
"""Write hooks/fixtures.generated.ts from the Python goal extractor.

The mod's TypeScript block finder (hooks/lint.ts) ports find_goal_block_records.
hooks/lint.test.ts runs it over the same files and over the EDGE_CASES below, and
expects the same blocks with the same raw character counts, which
benchmark_goals.py holds to 4,000, and the same diagnostics.

Usage:
    python3 scripts/gen_mod_fixtures.py          # rewrite the fixture file
    python3 scripts/gen_mod_fixtures.py --check  # exit 1 if it is out of date
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

KIT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KIT / "scripts"))

from goal_parsing import find_goal_block_records  # noqa: E402

SOURCES = sorted((KIT / "examples" / "goal-templates").glob("*.md")) + [
    KIT / "examples" / "verification-goal.md",
]
OUTPUT = KIT / "hooks" / "fixtures.generated.ts"

HEAD = "/goal Fix expiry.\n\nDone when:\n- It works.\n\nConstraints:\n- Keep the schema.\n\nVerification:\n"
CHECK = '- Command: {"command": "true", "cwd": ".", "evidence": "exit 0"}\n'
GOAL = HEAD + CHECK
BLOCKED = "If blocked:\n- Stop and report.\n"
MANUAL = HEAD + "- Manual: Read the docs.\n"
# Text the goal lost, or a Command record that is not plainly a check, has a
# diagnostic. A normal end has none. tests/test_explicit_checks.py runs these too.
EDGE_CASES = {
    "bold heading": GOAL + "\n**If blocked:**\n- Stop and report.\n",
    "markdown heading, no blank line": GOAL + "### If blocked\n- Stop and report.\n",
    "prose before a later section": GOAL + "\nKeep the API stable.\n\n" + BLOCKED,
    "prose left inside the fence": f"```text\n{GOAL}\nKeep the API stable.\n```\n",
    "markdown heading inside the fence": f"````\n{GOAL}\n# Notes\nKeep the API stable.\n````\n",
    "inner code block in a longer fence": f"````md\n{MANUAL}```sh\npytest -q\n```\n{BLOCKED}````\n",
    "inner code block in a tilde fence": f"~~~\n{MANUAL}```sh\npytest -q\n```\n{BLOCKED}~~~\n",
    "goal in a nested fence": f"````md\nUse this:\n\n```text\n{GOAL}```\n````\nShall I start it?\n",
    "code block attached to an unfenced goal": HEAD + "- Run this:\n```sh\npytest -q\n```\n\n" + BLOCKED,
    "wrapped Command record": HEAD + '- Command: {"command": "true",\n  "cwd": "."}\n',
    "Command label on the line before its record": HEAD + '- Command\n  : {"command": "true", "cwd": "."}\n',
    "Command record after an unknown heading": MANUAL + "Examples:\n" + CHECK,
    "Command record after an inline If blocked": MANUAL + "If blocked: show this example only\n" + CHECK,
    "Command record in an example section": MANUAL + "Examples:\nVerification:\n" + CHECK,
    "Command record in a second Verification section": MANUAL + "\n" + BLOCKED + "\nVerification:\n" + CHECK,
    "Command record in another section": GOAL + "\nIf blocked:\n" + CHECK,
    "code-indented Command record": HEAD + "\n    " + CHECK,
    "Command record in a tilde fence": MANUAL + "~~~text\n" + CHECK + "~~~\n",
    "Command record in an unclosed tilde fence": MANUAL + "~~~text\n" + CHECK + CHECK,
    "Command record in a fence after a blank line": MANUAL + "\n```text\n" + CHECK + "```\n",
    "Command record in an HTML comment": GOAL.replace("expiry.\n", "expiry.\n<!--\n") + "\n-->\n",
    "Command record with an Arabic digit marker": HEAD + CHECK.replace("- ", "\u0661. "),
    "nested Command record": HEAD + "- Manual: document this, do not run it:\n  " + CHECK,
    "tab-nested Command record": HEAD + "- Manual: document this, do not run it:\n\t" + CHECK,
    "Command record after an inline clause": HEAD + "- Manual: review it.\nConstraints: example only\n" + CHECK,
    "nested Verification heading": "/goal Document it.\nConstraints:\n- Show this example only:\n  Verification:\n  " + CHECK,
    "indented continuation after a blank line": HEAD + "- Review the output.\n\n  Also inspect the second file.\n",
    "stray line under a heading": "/goal Fix it.\nDone when:\nnot a bullet\n",
    "bullet outside any section": "/goal Fix it.\n\n- It works.\n",
    "wrapped objective without a section": "/goal Fix the bug that\nlets expired tokens through.\n",
    "one-line goal, then an unrelated section": "/goal Fix it. Done only when tests pass.\n\nNotes.\n\nVerification:\n- See above.\n",
    "unfenced goal, then conversation": GOAL + "\nShall I start it?\n\n- Yes\n- No\n",
    "unfenced goal, then a markdown section": GOAL + "\n## Brief\n\nVerification:\n- See above.\n",
    "unfenced goal, then an unrelated code block": GOAL + "\nHere is another unrelated example:\n\n```text\nVerification:\n- See above.\n```\n",
    "goal in a tilde fence, then a brief": f"~~~text\n{GOAL}\n~~~\n\nVerification:\n- See above.\n",
    "wrapped bullets, numbered records": HEAD + "1. Manual: Read the docs\n   and the guide.\n\n2. " + CHECK[2:],
    "fenced goal, then a brief": f"```text\n{GOAL}\n```\n\nVerification:\n- See above.\n",
    "two goals in one fence": f"```\n{GOAL}\n{GOAL}```\n",
    "consistently indented goal": "".join(f"  {line}" for line in GOAL.splitlines(keepends=True)),
    "bullets indented under their headings": re.sub(r"(?m)^- ", "  - ", GOAL) + "\n" + BLOCKED,
    "Command record nested under an indented bullet": HEAD + "  - Manual: an example, do not run it:\n    " + CHECK,
    "Command record at another indentation": HEAD + "  - Manual: Read the docs.\n" + CHECK,
    "goal in an HTML comment": f"<!--\n{GOAL}\n-->\n",
    "goal after an HTML comment": f"<!-- draft 2 -->\n{GOAL}",
    "goal in a second comment on one line": f"<!-- note --> <!-- archived\n{GOAL}\n-->\n",
    "goal in a comment opened after prose": f"Archived <!--\n{GOAL}\n-->\n",
    "goal in a comment opened inside another goal": f"{MANUAL}- Manual: Old checks. <!--\n\n{GOAL}\n-->\n",
    "Command record in a comment opened in a bullet": f"{MANUAL}- Manual: Old checks. <!--\n{CHECK}- Manual: End. -->\n",
    "archived goal after a code fence in a list": f"- ```sh\n  npm test\n  ```\n\n<!-- archived\n```text\n{GOAL}```\n-->\n",
    "archived goal after a Command bullet that is not a record":
        f"- ```sh\n  npm test\n  ```\n\n- Command: npm test <!-- archived\n```text\n{GOAL}```\n-->\n",
    "archived goal after a record and a comment opener":
        f"- ```sh\n  npm test\n  ```\n\n{CHECK.rstrip()} <!-- archived\n```text\n{GOAL}```\n-->\n",
    "archived goal after a malformed record":
        '- ```sh\n  npm test\n  ```\n\n- Command: {command: "npm test", note: "<!-- archived"}\n'
        f"```text\n{GOAL}```\n-->\n",
    "archived goal after a record with a trailing comma":
        '- ```sh\n  npm test\n  ```\n\n- Command: {"command": "npm test", "cwd": "<!-- archived",}\n'
        f"```text\n{GOAL}```\n-->\n",
    "archived goal after a record with a hidden character":
        '- ```sh\n  npm test\n  ```\n\n- Command: {"command": "npm test", "cwd": "<!-- archived\x1b[0m"}\n'
        f"```text\n{GOAL}```\n-->\n",
    "comment opener inside a record, then an arrow":
        HEAD + CHECK.replace("exit 0", "no <!-- left") + "\nThe arrow --> is text.\n",
    "archived goal after a code fence in a quote": f"> ```sh\n> npm test\n\n<!-- archived\n{GOAL}\n-->\n",
    "fenced goal about an unclosed comment": f"```text\n{GOAL.replace('expiry', 'titles with <!-- in them')}```\n",
    "goal after inline code that shows a comment opener": f"Archive it with `<!--`.\n\n{GOAL}",
    "goal after an empty comment": f"<!-->\n{GOAL}",
    "goal that mentions comments": GOAL.replace("It works.", "It removes `<!--` and <!-- TODO --> markers."),
    "goal in a comment after another goal": f"{MANUAL}<!--\n{GOAL}\n-->\n",
    "comment opener inside a record": HEAD + CHECK.replace("exit 0", "no <!-- left"),
    "path that starts like a goal": f"```text\n{GOAL}/goals/expiry.md must match.\n{BLOCKED}```\n",
    "inline If blocked after a blank line": GOAL + "\nIf blocked: Stop and ask me.\n",
    "inline If blocked after a tab": GOAL + "\nIf blocked:\tStop and ask me.\n",
    "inline If blocked in bold": GOAL + "\n**If blocked:** Stop and ask me.\n",
    "inline If blocked as a markdown heading": GOAL + "\n### If blocked: stop and ask me.\n",
    "inline If blocked with a space before its colon": GOAL + "\nIf blocked : Stop and ask me.\n",
    "If blocked heading with two spaces": GOAL + "\nIf  blocked:\n- Stop and ask me.\n",
    "hidden character before Command": HEAD + CHECK.replace("- ", "- \x85"),
    "hidden character before Verification": GOAL.replace("Verification:", "\x1fVerification:"),
    "hidden character on a blank line": HEAD + "\x85\n" + CHECK,
    "byte order mark inside a goal": HEAD + CHECK.replace("- ", "- \ufeff"),
    "byte order mark before a goal": "\ufeff" + GOAL,
    "unicode line separator in a bullet": "/goal Fix it.\nConstraints:\n- Example:\u2028Verification:\u2028" + CHECK,
}


def fixture(source: str, text: str) -> list[str]:
    records = find_goal_block_records(text, runtime="claude")
    return [
        "  {",
        f"    source: {json.dumps(source)},",
        f"    text: {json.dumps(text, ensure_ascii=False)},".replace("\u2028", "\\u2028"),
        f"    counts: {json.dumps([r['raw_character_count'] for r in records])},",
        f"    diagnostics: {json.dumps([r['diagnostics'] for r in records])},",
        "  },",
    ]


def render() -> str:
    lines = [
        "// Generated by scripts/gen_mod_fixtures.py from scripts/goal_parsing.py.",
        "// Do not edit: rerun the script after changing an example or the parser.",
        "",
        "export type GoalFixture = {",
        "  source: string",
        "  text: string",
        "  /** Python's raw_character_count for each block, in order. */",
        "  counts: number[]",
        "  /** Python's diagnostics for each block: the text a cut-off goal lost. */",
        "  diagnostics: string[][]",
        "}",
        "",
        "export const GOAL_FIXTURES: GoalFixture[] = [",
    ]
    for path in SOURCES:
        lines += fixture(path.relative_to(KIT).as_posix(), path.read_text(encoding="utf-8"))
    lines += ["]", "", "export const EDGE_FIXTURES: GoalFixture[] = ["]
    for name, text in EDGE_CASES.items():
        lines += fixture(name, text)
    lines += ["]", ""]
    return "\n".join(lines)


def main() -> int:
    content = render()
    if "--check" in sys.argv[1:]:
        current = OUTPUT.read_text(encoding="utf-8") if OUTPUT.exists() else ""
        if current != content:
            print(f"{OUTPUT.relative_to(KIT)} is out of date; run scripts/gen_mod_fixtures.py", file=sys.stderr)
            return 1
        print(f"{OUTPUT.relative_to(KIT)} is up to date")
        return 0
    OUTPUT.write_text(content, encoding="utf-8")
    print(f"wrote {OUTPUT.relative_to(KIT)} ({len(SOURCES)} sources)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
