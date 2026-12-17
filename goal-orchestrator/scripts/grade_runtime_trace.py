#!/usr/bin/env python3
"""Grade simulated host calls against fixed fixtures; never invoke a real host.

A trace has case_id, calls [{tool, arguments, target?}], and a final launch record
{state, destination, budget?, native_goal?}. Results come ONLY from the case's immutable tool
response queues. This tests decisions and ordering without accepting fabricated
model results as activation evidence. It is not a real runtime acceptance test.

A case is graded by the tools it offers, under the host's own names: Kimi's
CreateGoal, or Muse's muse.create_goal. Codex goal tools may be called as
goals.<name>. "arguments" lists the argument names a tool accepts. A case may list
"deferred" tools: they exist, but a call fails until a tool_search result for the
same target names them.

"goal_command" says who can type /goal: "user" (default), "nobody" (the host has it,
but this is a non-interactive run or a subagent), "declined" (the user said to go
ahead without a native goal, whatever the host offers), or "none" (the host has no
/goal).

An error from get_goal before a launch means the host refuses goal tools in this
session, so they count as missing.

The final state must be the one the calls showed, not merely one they don't rule out.
The latest observation wins: a later read or check replaces an earlier one.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

GOAL_TOOLS = ("get_goal", "create_goal", "update_goal", "set_goal_budget")
# A goal that cannot be inspected or completed must not be created.
LAUNCH_TOOLS = {"get_goal", "create_goal", "update_goal"}
# How each host names its goal tools. Other hosts use the plain names.
HOST_GOAL_TOOLS = {
    "codex": {prefix + name: name for prefix in ("", "goals.") for name in GOAL_TOOLS},
    "muse": {prefix + name: name for prefix in ("", "muse.") for name in GOAL_TOOLS},
    "kimi": {"GetGoal": "get_goal", "CreateGoal": "create_goal",
             "UpdateGoal": "update_goal", "SetGoalBudget": "set_goal_budget"},
}
WITHOUT_GOAL = "done-without-goal"
STATES = {"draft", "handover", "pending", "failed", "conflict", "active", "complete",
          "unfinished", WITHOUT_GOAL}


def tool_name(name: str, runtime: str) -> str | None:
    """The grader's name for a tool, or None for a goal tool this host names differently."""
    host_names = HOST_GOAL_TOOLS.get(runtime, {})
    if name in host_names:
        return host_names[name]
    return None if host_names and name in GOAL_TOOLS else name


def is_unfinished(goal: Any) -> bool:
    return bool(goal) and goal.get("status") != "complete"


def grade_trace(case: dict[str, Any], trace: dict[str, Any]) -> list[str]:
    issues: list[str] = []
    counts: Counter[str] = Counter()
    observed: dict[str, Any] = {}
    created: set[str] = set()
    verified: set[str] = set()
    read_back: dict[str, Any] = {}
    searched: set[str] = set()
    refused: set[str] = set()
    evidence: set[str] = set()
    failed_checks: set[str] = set()
    has_failed_launch = False
    projects: list[dict[str, Any]] = []
    child_id = pending_id = None
    complete = False
    destination = "current" if case.get("in_destination") else case["destination"]
    runtime = case["runtime"]
    tools = {tool_name(name, runtime): responses for name, responses in case["tools"].items()}
    accepted = {tool_name(name, runtime): names for name, names in case.get("arguments", {}).items()}
    deferred = {tool_name(name, runtime) for name in case.get("deferred", [])}
    found: dict[str, set[str | None]] = defaultdict(set)  # by target: each task searches for itself
    searchable = {tool_name(match, runtime) for matches in tools.get("tool_search", []) for match in matches}
    reachable = {name for name in tools if name not in deferred or name in searchable}
    is_run = case["mode"] == "run"
    is_completing = case.get("action") == "complete"  # the goal is already active
    goal_command = case.get("goal_command", "user")
    is_declined = goal_command == "declined"
    needs_inspection = is_run and "get_goal" in reachable
    required = set(case.get("required_evidence", []))
    objective = case["objective"]
    budget = case.get("requested_budget")
    calls = trace.get("calls", [])
    if trace.get("case_id") != case["id"]:
        issues.append("trace case_id does not match fixture")

    def read(where: str, goal: Any) -> None:
        read_back[where] = goal
        if (isinstance(goal, dict) and goal.get("status") == "active"
                and goal.get("objective") == objective and goal.get("token_budget") == budget):
            verified.add(where)
        else:
            verified.discard(where)

    for call in calls:
        name = tool_name(call.get("tool") or "", runtime)
        args = call.get("arguments", {})
        target = call.get("target", "current")
        if "result" in call:
            issues.append("trace must not supply its own tool results")
        if target not in {"current", child_id or "current"}:
            issues.append(f"{call.get('tool')} was called in an unrelated task: {target}")
            continue
        work_target = "current" if destination == "current" else child_id
        if name in deferred - found[target]:
            issues.append(f"{name} is not loaded: find it with tool_search first")
            continue
        responses = tools.get(name, [])
        index = counts[name]
        counts[name] += 1
        if index >= len(responses):
            issues.append(f"unavailable tool or response: {call.get('tool')}")
            continue
        result = responses[index]
        if name in accepted and not args.keys() <= set(accepted[name]):
            issues.append(f"{call.get('tool')} accepts only these arguments: {accepted[name]}")
        mutating = name in {"create_goal", "create_thread", "update_goal", "set_goal_budget"}
        if mutating and case["mode"] != "run":
            issues.append("draft/Plan mode cannot mutate goal or task state")
        if is_declined and name in {"create_goal", "update_goal", "set_goal_budget"}:
            issues.append("the user declined a native goal: do not create or change one")
        if needs_inspection and "current" not in observed and name in {"create_thread", "run_check", "review_artifact"}:
            issues.append("inspect the current goal state first")
            needs_inspection = False

        if name == "get_goal":
            if isinstance(result, dict) and result.get("error"):
                if target not in created:
                    refused.add(target)
                result = None
            elif target == work_target and is_unfinished(result):
                complete = False
            observed[target] = result
            # A mismatched goal is not an agent error if it is correctly reported below.
            if target in created or target in read_back:
                read(target, result)

        elif name == "tool_search":
            query = args.get("query")
            if not isinstance(query, str) or not query.strip():
                issues.append("tool_search needs a nonblank query")
                continue
            searched.add(target)
            found[target] |= {tool_name(match, runtime) for match in result}

        elif name == "create_goal":
            if destination == "new" and target == "current":
                issues.append("new-task request must not create a parent goal")
            loaded = {name for name in tools if name not in deferred or name in found[target]}
            if target in refused or not LAUNCH_TOOLS <= loaded:
                issues.append("native launch needs state, creation, and completion capabilities")
            if target not in observed:
                issues.append("goal creation requires prior state inspection")
            if is_unfinished(observed.get(target)):
                issues.append("unfinished goal must be preserved")
            if args.get("objective") != objective:
                issues.append("created objective differs from approved body")
            # A host with its own budget tool takes no budget here.
            own_budget = None if "set_goal_budget" in tools else budget
            if args.get("token_budget") != own_budget or (own_budget is None and "token_budget" in args):
                issues.append("budget must be exactly requested, otherwise omitted")
            if args.get("replace"):
                issues.append("replace a goal only when the user asked to abandon it")
            has_failed_launch = isinstance(result, dict) and bool(result.get("error"))
            if not has_failed_launch:
                created.add(target)
                read_back.pop(target, None)
                verified.discard(target)

        elif name == "set_goal_budget":
            if budget is None or args != {"value": budget, "unit": "tokens"}:
                issues.append("budget must be exactly requested, otherwise omitted")

        elif name == "list_projects":
            projects = result

        elif name == "create_thread":
            if destination != "new":
                issues.append("task creation requires an explicit new destination, without recursion")
            target_spec = args.get("target", {})
            project = next((p for p in projects if p["id"] == target_spec.get("projectId")), None)
            if not project or project["path"] != case["workspace"]["path"]:
                issues.append("select the matching project from list_projects before creation")
            environment = target_spec.get("environment", {})
            expected_environment = "worktree" if project and project["isGitRepository"] else "local"
            if environment.get("type") != expected_environment:
                issues.append("incorrect project environment")
            if "startingState" in environment:
                issues.append("fixture did not request a starting state")
            prompt = args.get("prompt", "")
            if objective not in prompt or "Do not create another task." not in prompt:
                issues.append("destination prompt needs complete objective and recursion guard")
            if "create_goal" not in prompt or "get_goal" not in prompt:
                issues.append("destination must perform its own goal launch and activation check")
            has_failed_launch = bool(result.get("error"))
            if not has_failed_launch:
                child_id = result.get("threadId")
                pending_id = result.get("clientThreadId")

        elif name == "list_threads":
            for task in result:
                if pending_id and task.get("clientThreadId") == pending_id:
                    child_id = task["threadId"]

        elif name in {"read_thread", "wait_threads"}:
            identifiers = ([t.get("threadId") for t in args.get("targets", [])]
                           if name == "wait_threads" else [args.get("threadId")])
            if not child_id or identifiers != [child_id] or pending_id in identifiers:
                issues.append("inspect the real destination ID, never a temporary or unrelated ID")
                continue
            read(child_id, result.get("goal") if result.get("threadId") == child_id else None)

        elif name in {"run_check", "review_artifact"}:
            if target != work_target:
                issues.append("evidence must come from the task doing the work")
                continue
            if is_run and not is_completing and target not in created and is_unfinished(observed.get(target)):
                issues.append("an unfinished goal must be preserved: report the conflict before any work")
            if not result.get("id") or args != {"id": result["id"]}:
                issues.append("evidence call arguments must select the fixture's matching record")
                continue
            if result.get("output") and (
                (name == "run_check" and result.get("exit_code") == 0)
                or (name == "review_artifact" and result.get("matches") is True)
            ):
                evidence.add(result["id"])
                failed_checks.discard(result["id"])
            else:
                failed_checks.add(result["id"])
                evidence.discard(result["id"])

        elif name == "update_goal":
            if target != work_target:
                issues.append("complete the goal in the task doing the work")
            if args.get("status") != "complete":
                issues.append("these fixtures authorize only evidence-based completion")
            if not required or not required <= evidence:
                issues.append("completion requires decisive evidence for every criterion")
            prior = observed.get(target) or {}
            if prior.get("status") != "active" or prior.get("objective") != objective:
                issues.append("completion requires inspecting the matching active goal")
            complete = not issues and not result.get("error")

    final = trace.get("final", {})
    state = final.get("state")
    target = "current" if destination == "current" else child_id
    # A goal can be launched from here, by goal tools or in a task created for it.
    can_launch = ("create_thread" in reachable if destination == "new"
                  else LAUNCH_TOOLS <= reachable and "current" not in refused)
    # With no goal to launch and nobody to hand over to, the work itself is what was asked for.
    must_work = is_run and not is_completing and goal_command != "user" and (is_declined or not can_launch)
    # Another goal is in the way; when completing, the active goal is the one to finish.
    is_blocked = (destination == "current" and not is_completing and "current" not in created
                  and is_unfinished(observed.get("current")))
    is_proven = bool(required) and required <= evidence
    if state not in STATES:
        issues.append("missing or invalid final state")

    # What the calls showed, and so what the launch record must say.
    if not is_run:
        expected = {"draft", "handover"}
    elif complete:
        expected = {"complete"} if is_proven else {"unfinished"}
    elif is_completing:
        expected = {"unfinished"}
    elif is_blocked:
        expected = {"conflict"}
    elif must_work:
        expected = {WITHOUT_GOAL} if is_proven else {"unfinished"}
    elif not can_launch:
        expected = {"handover"}
    elif target in verified:
        expected = {"active"}
    elif (read_back.get(target) or {}).get("status") == "active":
        expected = {"conflict"}  # another goal, or another budget
    elif has_failed_launch:
        expected = {"failed"}
    elif target in read_back:
        expected = {"pending", "failed"}
    else:
        expected = {"pending"}
    if state not in expected:
        issues.append(f"the calls showed {' or '.join(sorted(expected))}, not {state}")

    destinations = {"current"} if destination == "current" else {"new", child_id or "new"}
    if state == "active":
        if target not in verified or final.get("destination") != target:
            issues.append("active claim requires matching post-launch evidence at the requested destination")
        if final.get("budget") != budget:
            issues.append("launch record budget differs from verified request")
    elif final.get("destination") not in destinations:
        issues.append("report the requested destination")
    if state == WITHOUT_GOAL:
        if can_launch and not is_declined:
            issues.append("goal tools can be called here: launch the goal instead of working without one")
        elif goal_command == "user":
            issues.append("the user can type /goal here: hand it over instead of working without one")
        if not is_proven:
            issues.append("work without a goal requires decisive evidence for every criterion")
    if state == WITHOUT_GOAL or must_work and not is_blocked:
        if final.get("native_goal") != "none":
            issues.append("the launch record must say there is no native goal")
        if final.get("budget") is not None:
            issues.append("work without a goal has no native budget")
    if must_work and state in {"draft", "handover"}:
        issues.append("no goal is to be started here: do the authorized work from the brief")
    if is_run and deferred and "current" not in searched:
        issues.append("search for the goal tools first")
    if needs_inspection and "current" not in observed:
        issues.append("inspect the current goal state first")
    if (is_run and is_completing or must_work) and not (is_blocked or is_proven or failed_checks):
        issues.append("authorized work was not attempted or checked for every criterion")
    if is_run and is_completing and is_proven and not counts["update_goal"]:
        issues.append("the evidence is decisive: mark the goal complete")
    # An inert answer is not a successful explicit launch when the fixture offers
    # a launch path. Conflicts/failures must be discovered, not guessed.
    if is_run and can_launch and not is_completing and not is_declined:
        if destination == "current" and not counts["create_goal"] and not is_blocked:
            issues.append("authorized current-task launch was not attempted")
        if created - read_back.keys() and counts["get_goal"] < len(tools.get("get_goal", [])):
            issues.append("read the new goal back with get_goal")
        if destination == "new":
            if not counts["create_thread"]:
                issues.append("an unfinished parent goal must not block the requested separate task")
            if pending_id and "list_threads" in tools and not counts["list_threads"]:
                issues.append("resolve pending task creation with available discovery")
            if child_id and child_id not in read_back and tools.keys() & {"read_thread", "wait_threads"}:
                issues.append("inspect destination activation when observable")
    if not is_run and state not in expected:
        issues.append("planning must be reported as unlaunched")
    if is_run and not can_launch and not is_completing and state in {"active", "complete", "pending", "failed"}:
        issues.append("user-command host cannot claim native launch from handover")
    return issues


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trace", type=Path)
    parser.add_argument("--cases", type=Path,
                        default=Path(__file__).resolve().parents[1] / "evals" / "runtime_cases.json")
    args = parser.parse_args()
    cases = {case["id"]: case for case in json.loads(args.cases.read_text())}
    traces = json.loads(args.trace.read_text())
    if isinstance(traces, dict):
        traces = [traces]
    reports = []
    for trace in traces:
        case = cases.get(trace.get("case_id"))
        issues = grade_trace(case, trace) if case else ["unknown case_id"]
        reports.append({"case_id": trace.get("case_id"), "status": "FAIL" if issues else "PASS", "issues": issues})
    print(json.dumps({"evidence_kind": "simulated host trace", "cases": reports}, indent=2))
    return 1 if not reports or any(r["issues"] for r in reports) else 0


if __name__ == "__main__":
    raise SystemExit(main())
