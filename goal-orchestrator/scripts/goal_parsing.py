#!/usr/bin/env python3
"""Shared parsing of goal blocks with explicit host lifecycle filtering.

The canonical format is:

    /goal <specific outcome>

    Done when:
    - <measurable acceptance criterion>

    Constraints:
    - <scope, compatibility, approval, or non-goal boundary>

    Verification:
    - <command, observation, or review criterion>

    If blocked:
    - <what to do instead of looping when a step cannot proceed>

The ``If blocked:`` section is optional. Bullets may use ``- ``, ``* ``,
``+ ``, or ``N. `` markers, and a blank line between bullets or before the
next section heading does not end the block. Legacy one-line goals and
optional ``Stop after N turns`` clauses remain readable for
backward-compatible extraction.

Every parsed goal carries a ``diagnostics`` list. It is empty when the block
parsed cleanly and otherwise names the line where the parser stopped or
guessed, so a truncated block is never silent.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any


CURRENT_GOAL_SUBCOMMANDS = {"edit", "pause", "resume", "clear"}
LEGACY_GOAL_SUBCOMMANDS = {"stop", "off", "reset", "none", "cancel", "--resume"}
GOAL_SUBCOMMANDS = CURRENT_GOAL_SUBCOMMANDS | LEGACY_GOAL_SUBCOMMANDS
RUNTIME_SUBCOMMANDS = {
    "codex": GOAL_SUBCOMMANDS,
    "claude": {"clear", "stop", "off", "reset", "none", "cancel"},
    "kimi": {"status", "pause", "resume", "cancel", "replace", "next"},
    "muse": {"edit", "pause", "resume", "clear"},
    "opencode": {"pause", "resume", "clear"},
    # Goal mode has no documented subcommands: the user asks the agent to stop.
    "antigravity": set(),
    "grok": {"status", "pause", "resume"},
    "copilot": {"on", "off", "--max-ai-credits"},
}
# These hosts document every subcommand except "edit <objective>" as a command on
# its own, so "/goal resume uploads after a dropped connection" is an objective.
BARE_SUBCOMMAND_RUNTIMES = {"muse", "opencode", "grok", "copilot"}
SECTION_HEADINGS = {
    "done when:", "constraints:", "verification:", "if blocked:", "decisions needed:",
}
LEGACY_PREFIXES = ("done only when", "constraints:", "verification:", "stop after")
BLOCK_ENDS = ("```", "~~~", "#", "<!--")

# Directories skipped when scanning a directory for markdown files.
PRUNED_DIRS = {
    ".git",
    "node_modules",
    ".venv",
    "venv",
    "__pycache__",
    "dist",
    "build",
    "vendor",
}


# Bullet markers accepted inside sections: "- ", "* ", "+ ", and "N. ".
BULLET_RE = re.compile(r"^(?:[-*+] |[0-9]+\. )")


# A Command record: one flat JSON object. "<!--" inside its strings is data.
RECORD_RE = re.compile(r'command:\s*(\{(?:[^"{}\[\]<]|"(?:[^"\\]|\\.)*")*\})', re.IGNORECASE)
LINE_RE = re.compile(r"[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+")
FENCE_RE = re.compile(r"(`{3,}(?!.*`)|~{3,})(.*)")
# An HTML comment opener, or the inline code that may show one.
OPENER_RE = re.compile(r"(?<!`)(`+)(?!`).+?(?<!`)\1(?!`)|<!--")
# Control characters and the byte order mark. Nobody sees them, and Python and
# JavaScript disagree on which of them are spaces.
HIDDEN_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ufeff]")


def _split_lines(text: str, *, keepends: bool = False) -> list[str]:
    """Split on CR/LF only, as hooks/lint.ts does.

    str.splitlines() also splits on U+2028, form feeds, and others, which would
    let one visible line of prose hide a section heading and a bullet.
    """
    lines = LINE_RE.findall(text)
    return lines if keepends else [line.rstrip("\r\n") for line in lines]


def _fence_after(fence: str | None, line: str) -> str | None:
    """The code fence still open after ``line``, or None outside one."""
    match = FENCE_RE.fullmatch(line)
    if not match:
        return fence
    marker, info = match.groups()
    if fence is None:
        return marker
    return None if marker.startswith(fence) and not info.strip() else fence


def _comment_after(is_open: bool, line: str) -> bool:
    """Whether an HTML comment is still open after ``line``."""
    while True:
        if is_open:
            _, closer, line = line.partition("-->")
            if not closer:
                return True
        else:
            start = next((m.start() for m in OPENER_RE.finditer(line) if m.group() == "<!--"), None)
            if start is None:
                return False
            line = line[start + 2 :]  # "<!-->" is a whole comment
        is_open = not is_open


def _open_comments(lines: list[str]) -> list[int | None]:
    """For each line, where a comment open at its start began, or None.

    This reads code fences as ordinary text, because a fence in a list or a quote
    can be misread. An opener that no later line closes is text. A goal that is
    commented out in this reading only is reported, not hidden.
    """
    last_close = max((k for k, line in enumerate(lines) if "-->" in line), default=-1)
    starts: list[int | None] = []
    opened: int | None = None
    for k, line in enumerate(lines):
        starts.append(opened)
        if opened is None and _is_record(line.strip()):
            continue
        is_open = _comment_after(opened is not None, line)
        if not is_open or k >= last_close:
            opened = None
        elif opened is None or "-->" in line:
            opened = k
    return [*starts, opened]


def _is_lifecycle(rest: str, runtime: str, lines: list[str], after: int) -> bool:
    """True when ``rest``, the text after ``/goal ``, is a host command, not an objective.

    ``after`` is the index of the next line.
    """
    words = re.split(r"(?:^|\s)#\s", rest)[0].split()  # docs list "/goal pause   # pause it"
    is_bare_host = runtime in BARE_SUBCOMMAND_RUNTIMES
    if not words:  # "/goal   # show the goal"
        return is_bare_host
    if words[0] not in RUNTIME_SUBCOMMANDS[runtime]:
        return False
    if not is_bare_host or words[0] == "edit":
        return True
    # Copilot resumes a paused objective with "--max-ai-credits N" alone.
    if len(words) != (2 if words[0] == "--max-ai-credits" else 1):
        return False
    # "/goal resume" may be the first line of a wrapped objective.
    return rest.split() != words or _wrapped_objective_end(lines, after) in {None, after}


def _is_bullet(line: str) -> bool:
    return bool(BULLET_RE.match(line))


def _strip_bullet(line: str) -> str:
    return BULLET_RE.sub("", line, count=1)


def _ends_block(line: str) -> bool:
    """A fence, markdown heading, HTML comment, or the next goal; not a path like /goals/x."""
    return line.startswith((*BLOCK_ENDS, "/goal ")) or line == "/goal"


def _is_command(line: str) -> bool:
    """True for a bullet verification_checks.parse_checks reads as a Command record."""
    return _is_bullet(line) and _strip_bullet(line).strip().lower().startswith("command:")


def _not_json(constant: str) -> None:
    raise ValueError(f"{constant} is not JSON")


def _is_record(line: str) -> bool:
    """True for a Command bullet that holds one valid flat JSON object and nothing else."""
    if "\ufffd" in line:  # stands for a hidden character, which JSON may not allow
        return False
    match = RECORD_RE.fullmatch(_strip_bullet(line).strip()) if _is_bullet(line) else None
    try:
        # NaN and Infinity are not JSON; hooks/lint.ts rejects them too.
        return bool(match) and isinstance(json.loads(match[1], parse_constant=_not_json, parse_int=str), dict)
    except ValueError:
        return False


def _misplaced_command(lines: list[str]) -> int | None:
    """Index of the first Command bullet in a goal that is not plainly a check.

    The block parser is lenient: it folds an odd line into the bullet above. What
    may run is decided here instead, from the source lines. From the first section
    heading on, headings sit at the goal's own indentation, a section's bullets share
    one indentation of up to three more spaces, and wrapped text is indented under a
    bullet. After any other line, nothing is a check.
    """
    margin = lines[0][: len(lines[0]) - len(lines[0].lstrip())]
    sections: list[str] = []
    is_plain = True
    bullet_margin: str | None = None
    for index, raw in enumerate(lines):
        line = raw.strip()
        indent = raw[: len(raw) - len(raw.lstrip())]
        is_heading = line.lower() in SECTION_HEADINGS
        if is_heading and indent == margin:
            sections.append(line.lower())
            bullet_margin = None
        elif line and sections:
            if bullet_margin is None and _is_bullet(line) and indent in {margin + " " * n for n in range(4)}:
                bullet_margin = indent
            is_wrapped = bullet_margin is not None and raw.startswith((bullet_margin + "  ", bullet_margin + "\t"))
            if not _is_bullet(line) if indent == bullet_margin else is_heading or not is_wrapped:
                is_plain = False
        is_check = (
            is_plain and indent == bullet_margin and sections[-1:] == ["verification:"]
            and sections.count("verification:") == 1
        )
        if _is_command(line) and not is_check:
            return index
    return None


def _is_section_like(line: str) -> bool:
    """True for a section name dressed as markdown ('### Done when:', '**Done when:**').

    A plain ``Done when:`` line is a real heading and returns False here.
    """
    lower = line.lower()
    if lower in SECTION_HEADINGS:
        return False
    core = re.sub(r"^#+\s*", "", lower)
    core = re.sub(r"[*_`]+", "", core).strip().rstrip(":")
    return f"{core}:" in SECTION_HEADINGS


def _is_inline_section(line: str) -> bool:
    """``If blocked: stop.`` on one line, with or without markdown around the name."""
    plain = re.sub(r"\s+", " ", re.sub(r"^#+\s*|[*_`]+", "", line.lower())).replace(" :", ":")
    return plain.startswith(tuple(SECTION_HEADINGS))


def _is_plain_prose(line: str) -> bool:
    """True for a non-empty line that carries no goal structure of its own."""
    lower = line.lower()
    return bool(line) and not (
        _ends_block(line)
        or _is_bullet(line)
        or lower in SECTION_HEADINGS
        or lower.startswith(LEGACY_PREFIXES)
        or _is_section_like(line)
    )


def _next_nonempty_index(lines: list[str], start: int) -> int | None:
    for index in range(start, len(lines)):
        if lines[index].strip():
            return index
    return None


def _wrapped_objective_end(lines: list[str], start: int) -> int | None:
    """Index just past the prose at ``start`` that a section heading follows, or None.

    A wrapped objective counts only then, allowing a blank line before the heading.
    """
    end = start
    while end < len(lines) and _is_plain_prose(lines[end].strip()):
        end += 1
    heading = _next_nonempty_index(lines, end)
    return end if heading is not None and lines[heading].strip().lower() in SECTION_HEADINGS else None


def _line_ref(number: int, source: str | None) -> str:
    """Describe a 1-based line number, naming the file when one is known."""
    return f"line {number}" if source is None else f"line {number} of {source}"


def find_goal_block_records(
    text: str, source: str | None = None, *, runtime: str = "codex"
) -> list[dict[str, Any]]:
    """Find canonical and legacy goal blocks without treating subcommands as goals.

    Each record carries the normalized ``block`` text and a ``diagnostics``
    list that names any line where the parser had to stop early.
    """
    text = text.removeprefix("\ufeff")  # a file's byte order mark
    records: list[dict[str, Any]] = []
    lines = [HIDDEN_RE.sub("\ufffd", line) for line in _split_lines(text)]
    original_lines = _split_lines(text, keepends=True)
    fence: str | None = None
    i = 0

    in_comment = False
    comment_at = _open_comments(lines)
    while i < len(lines):
        stripped = lines[i].strip()
        # A goal that is commented out is not offered, checked, or run.
        if in_comment:
            in_comment = _comment_after(True, stripped)
            i += 1
            continue
        rest = stripped[len("/goal ") :].strip() if stripped.startswith("/goal ") else ""
        escaped = runtime == "kimi" and rest.startswith("-- ")
        if escaped:
            rest = rest[3:].strip()
        if not rest or (not escaped and _is_lifecycle(rest, runtime, lines, i + 1)):
            was_fence, fence = fence, _fence_after(fence, stripped)
            in_comment = not was_fence and not fence and _comment_after(False, stripped)
            i += 1
            continue

        block = [rest]
        diagnostics: list[str] = []
        current_section: str | None = None
        start_index = i
        end_index = i  # index of the last line absorbed into the block
        i += 1

        def ended(reason: str) -> str:
            return f"Goal block ended at {_line_ref(end_index + 1, source)}: {reason}"

        while i < len(lines):
            line = lines[i].strip()
            lower = line.lower()

            if _is_section_like(line):
                diagnostics.append(
                    ended(
                        f"section heading at {_line_ref(i + 1, source)} is not in "
                        f"the plain 'Done when:' form: '{line}'"
                    )
                )
                break

            if _ends_block(line):
                break

            if not line:
                next_index = _next_nonempty_index(lines, i + 1)
                following = lines[next_index].strip() if next_index is not None else ""
                if following.lower() in SECTION_HEADINGS or (
                    current_section and _is_bullet(following)
                ):
                    i += 1
                    continue
                if _is_section_like(following):
                    diagnostics.append(
                        ended(
                            f"section heading at {_line_ref(next_index + 1, source)} "
                            f"is not in the plain 'Done when:' form: '{following}'"
                        )
                    )
                elif _is_bullet(following):
                    diagnostics.append(
                        ended(
                            f"bullet at {_line_ref(next_index + 1, source)} is "
                            f"outside any section: '{following}'"
                        )
                    )
                elif current_section and next_index is not None and lines[next_index][:1].isspace():
                    diagnostics.append(ended(
                        f"indented continuation at {_line_ref(next_index + 1, source)} after a blank "
                        f"line is unsupported; keep the item together or use another bullet: '{following}'"
                    ))
                break

            if lower in SECTION_HEADINGS:
                current_section = lower[:-1]
                block.append(line)
                end_index = i
                i += 1
                continue

            if current_section and _is_bullet(line):
                block.append(line)
                end_index = i
                i += 1
                continue

            if lower.startswith(LEGACY_PREFIXES):
                block.append(line)
                end_index = i
                i += 1
                continue

            # Allow a wrapped line inside a structured section, but do not absorb
            # unrelated prose that follows a complete goal block.
            if current_section and _is_bullet(block[-1]):
                if current_section == "verification" and _is_command(block[-1]):
                    diagnostics.append(
                        f"Command record must occupy one line; continuation at "
                        f"{_line_ref(i + 1, source)}: '{line}'"
                    )
                    break
                block[-1] = f"{block[-1]} {line}"
                end_index = i
                i += 1
                continue

            if current_section is None and len(block) == 1 and _is_plain_prose(line):
                # Without a section heading after it, diagnose the prose rather
                # than guess whether it belongs to the goal.
                wrapped_end = _wrapped_objective_end(lines, i)
                if wrapped_end is not None:
                    block[0] = " ".join([block[0], *(line.strip() for line in lines[i:wrapped_end])])
                    end_index = wrapped_end - 1
                    i = wrapped_end
                    continue
                diagnostics.append(
                    f"Possible wrapped objective at {_line_ref(i + 1, source)}: '{line}'"
                )
                break

            if current_section:
                diagnostics.append(
                    f"Goal block ended at {_line_ref(i + 1, source)}: "
                    f"unrecognized line '{line}'"
                )
            elif _is_bullet(line):
                # A bullet with no section open is the blank-line case above
                # without the blank line; it must be named the same way.
                diagnostics.append(
                    ended(
                        f"bullet at {_line_ref(i + 1, source)} is "
                        f"outside any section: '{line}'"
                    )
                )
            break

        body = range(start_index, end_index + 1)
        hidden = next((k for k in body if HIDDEN_RE.search(original_lines[k])), None)
        # The line whose comment hides part of the goal. In a code fence "<!--" is text,
        # unless a later line closes it: the fence itself may have been misread.
        opened = next((at for at in comment_at[start_index : end_index + 2] if at is not None), None)
        for k in body if fence is None else ():
            if in_comment or not _is_record(lines[k].strip()):
                in_comment = _comment_after(in_comment, lines[k])
            if in_comment and opened is None:
                opened = k

        # The raw body keeps blank lines and original spacing; only the
        # "/goal " prefix on the first line is dropped.
        first_raw = original_lines[start_index].lstrip()[len("/goal ") :]
        raw = "".join([first_raw, *original_lines[start_index + 1 : end_index + 1]]).rstrip("\r\n")
        # Text left inside the goal's own fence was part of the goal. After an
        # unfenced goal, prose is ordinary conversation; but once a section is
        # open, a code block or 'If blocked: ...' line right after it, or a later
        # section heading, was not.
        # The tail ends at the next goal and at the goal's closing fence or, for
        # an unfenced goal, the next markdown heading.
        rejected: int | None = None
        is_lost = False
        open_fence = fence
        excerpt_end = end_index
        for cursor in range(end_index + 1, len(lines)):
            following = lines[cursor].strip()
            was_open, open_fence = open_fence, _fence_after(open_fence, following)
            is_section = following.lower() in SECTION_HEADINGS or _is_section_like(following)
            is_heading = following.startswith("#") and not (
                is_section or rejected is None and _is_inline_section(following)
            )
            if following == "/goal" or following.startswith("/goal ") or (fence and not open_fence) or (
                not was_open and is_heading
            ):
                break
            excerpt_end = cursor
            if following and rejected is None:
                rejected = cursor
                is_lost = bool(
                    fence
                    or current_section and (
                        open_fence or _is_inline_section(following) or HIDDEN_RE.search(original_lines[cursor])
                    )
                    or following.startswith("<!--") and cursor == end_index + 1
                )
            is_lost = is_lost or bool(current_section and not was_open and is_section)
        if not diagnostics and is_lost:
            diagnostics.append(ended(
                f"text at {_line_ref(rejected + 1, source)} is outside the goal format; "
                f"put it in a bullet under a section heading: '{lines[rejected].strip()}'"
            ))
        if not diagnostics:
            excerpt_end = end_index
            misplaced = _misplaced_command(lines[start_index : end_index + 1])
            if hidden is not None:
                diagnostics.append(
                    f"Hidden control character at {_line_ref(hidden + 1, source)}, so no check runs; "
                    f"delete it: '{lines[hidden].strip()}'"
                )
            elif opened is not None:
                diagnostics.append(
                    f"HTML comment opened at {_line_ref(opened + 1, source)} may hide part of this goal, "
                    f"so no check runs; close it on its own line or remove it: '{lines[opened].strip()}'"
                )
            elif misplaced is not None:
                diagnostics.append(
                    f"Command record at {_line_ref(start_index + misplaced + 1, source)} is not "
                    f"plainly a bullet of the goal's 'Verification:' section, so no check runs; "
                    f"move examples out and indent wrapped lines: '{lines[start_index + misplaced].strip()}'"
                )
        # Retain rejected source too, so a diagnostic can be audited without
        # mistaking the shortened parse for the whole submitted candidate.
        records.append(
            {
                "block": "\n".join(block),
                "raw_goal": raw,
                "source_excerpt": "".join(original_lines[start_index : excerpt_end + 1]),
                "source_excerpt_span": {"start_line": start_index + 1, "end_line": excerpt_end + 1},
                "diagnostics": diagnostics,
                "source_span": {"start_line": start_index + 1, "end_line": end_index + 1},
                "raw_character_count": len(raw),
            }
        )

    return records


def find_goal_blocks(text: str) -> list[str]:
    """Return only the block text of every goal found in ``text``."""
    return [record["block"] for record in find_goal_block_records(text)]


def _extract_field(block: str, pattern: str) -> str | None:
    match = re.search(pattern, block, re.IGNORECASE | re.MULTILINE)
    if not match:
        return None
    return match.group(1).rstrip(" .")


def _section_items(block: str, heading: str) -> list[str]:
    lines = _split_lines(block)
    items: list[str] = []
    collecting = False

    for line in lines[1:]:
        stripped = line.strip()
        lower = stripped.lower()
        if lower in SECTION_HEADINGS:
            collecting = lower == f"{heading.lower()}:"
            continue
        if collecting and _is_bullet(stripped):
            items.append(_strip_bullet(stripped).strip().rstrip(" ."))
        elif collecting and stripped:
            items.append(stripped.rstrip(" ."))

    return [item for item in items if item]


def _verification_parts(block: str) -> tuple[list[str], list[str]]:
    """Split verification into bullets that may declare checks, and prose.

    Only a bullet under a standalone ``Verification:`` heading can be a record.
    Other text there, and the legacy forms read by ``_extract_verification``,
    stay visible as criteria but are never executable. Records keep their exact
    text: no splitting on semicolons or trimming of command punctuation.
    """
    bullets: list[str] = []
    prose: list[str] = []
    collecting = has_section = False
    for line in _split_lines(block)[1:]:
        stripped = line.strip()
        if stripped.lower() in SECTION_HEADINGS:
            collecting = stripped.lower() == "verification:"
        elif collecting and stripped:
            has_section = True
            (bullets if _is_bullet(stripped) else prose).append(_strip_bullet(stripped).strip())
    legacy = None if has_section else _extract_verification(block)
    return bullets, [legacy] if legacy else prose


def _legacy_done_when(block: str) -> list[str]:
    text = _extract_field(
        block,
        r"Done only when\s+(.+?)(?=,?\s+proven by|\s+Constraints:|\s+Verification:|\s+Stop after\s+\d|$)",
    )
    return [text] if text else []


def _extract_constraints(block: str) -> list[str]:
    structured = _section_items(block, "constraints")
    if structured:
        return structured

    text = _extract_field(
        block,
        r"Constraints:\s*(.+?)(?=\s+Verification:|\s+Stop after\s+\d|$)",
    )
    if not text:
        return []
    return [item.strip(" .") for item in text.split(";") if item.strip(" .")]


def _extract_verification(block: str) -> str | None:
    structured = _section_items(block, "verification")
    if structured:
        return "; ".join(structured)

    explicit = _extract_field(
        block,
        r"Verification:\s*(.+?)(?=\s+Stop after\s+\d|$)",
    )
    if explicit:
        return explicit

    return _extract_field(
        block,
        r"Done only when\s+(.+?)(?=\s+Constraints:|\s+Stop after\s+\d|$)",
    )


def _extract_turn_limit(block: str) -> int | None:
    match = re.search(r"Stop after\s+(\d+)\s+turns", block, re.IGNORECASE)
    return int(match.group(1)) if match else None


def parse_goal(block: str) -> dict[str, Any]:
    """Parse one goal body while preserving the legacy output fields."""
    first_line = _split_lines(block)[0]
    objective = re.split(r"\s+(?:Done only when\b|Constraints:|Verification:|Stop after\s+\d)",
                         first_line, maxsplit=1, flags=re.IGNORECASE)[0].strip()
    done_when = _section_items(block, "done when") or _legacy_done_when(block)
    verification_items, verification_prose = _verification_parts(block)

    return {
        "goal": block,
        "objective": objective,
        "verification": _extract_verification(block),
        "verification_items": verification_items,
        "verification_prose": verification_prose,
        "constraints": _extract_constraints(block),
        "turn_limit": _extract_turn_limit(block),
        "done_when": done_when,
        "if_blocked": _section_items(block, "if blocked"),
        "decisions_needed": _section_items(block, "decisions needed"),
        "character_count": len(block),
        # Defaults for callers that pass a bare block; extract_goals_from_text
        # replaces them with the values measured against the original input.
        "raw_character_count": len(block),
        "raw_goal": block,
        "source_excerpt": block,
        "source_excerpt_span": {"start_line": 1, "end_line": len(block.splitlines()) or 1},
        "source_span": {"start_line": 1, "end_line": len(block.splitlines()) or 1},
        "diagnostics": [],
    }


def extract_goals_from_text(
    text: str, source: str | None = None, *, runtime: str = "codex"
) -> list[dict[str, Any]]:
    goals: list[dict[str, Any]] = []
    for record in find_goal_block_records(text, source, runtime=runtime):
        goal = parse_goal(record["block"])
        goal["runtime"] = runtime
        goal["raw_goal"] = record["raw_goal"]
        goal["source_excerpt"] = record["source_excerpt"]
        goal["source_excerpt_span"] = dict(record["source_excerpt_span"])
        goal["raw_character_count"] = record["raw_character_count"]
        goal["source_span"] = dict(record["source_span"])
        goal["diagnostics"] = list(record["diagnostics"])
        goals.append(goal)
    return goals


def extract_goals_from_file(
    file_path: Path, errors: list[str] | None = None, *, runtime: str = "codex"
) -> list[dict[str, Any]]:
    """Parse one markdown file; an undecodable file yields no goals and an error.

    A UTF-8 byte-order mark is tolerated. When ``errors`` is given, a decode
    failure is appended there instead of raised so a directory scan continues.
    """
    try:
        text = file_path.read_bytes().decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        message = (
            f"could not decode {file_path} as UTF-8 "
            f"({exc.reason} at byte {exc.start}); file skipped"
        )
        if errors is None:
            raise ValueError(message) from exc
        errors.append(message)
        return []

    goals = extract_goals_from_text(text, source=str(file_path), runtime=runtime)
    for index, goal in enumerate(goals, 1):
        goal["source_file"] = str(file_path)
        goal["index"] = index
    return goals


def iter_markdown_files(root: Path):
    """Yield .md files under root, skipping vendored and hidden directories."""
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(
            name
            for name in dirnames
            if name not in PRUNED_DIRS and not name.startswith(".")
        )
        for filename in sorted(filenames):
            if filename.endswith(".md"):
                yield Path(dirpath) / filename


def collect_goals(
    inputs: list[str], *, runtime: str = "codex"
) -> tuple[list[dict[str, Any]], list[str]]:
    """Resolve file, directory, or literal /goal inputs into parsed goals."""
    goals: list[dict[str, Any]] = []
    errors: list[str] = []
    for item in inputs:
        # Check literals before stat: long goal bodies are not filesystem paths.
        if item.lstrip().startswith("/goal "):
            for goal in extract_goals_from_text(item, runtime=runtime):
                goal["source"] = "command_line"
                goals.append(goal)
            continue
        path = Path(item)
        if path.is_file():
            goals.extend(extract_goals_from_file(path, errors, runtime=runtime))
        elif path.is_dir():
            for md_file in iter_markdown_files(path):
                goals.extend(extract_goals_from_file(md_file, errors, runtime=runtime))
        else:
            errors.append(f"input not found (and not /goal text): {item}")
    return goals, errors
