from __future__ import annotations

import copy
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from grade_runtime_trace import grade_trace

CASES = {case["id"]: case for case in json.loads((ROOT / "evals/runtime_cases.json").read_text())}


def call(tool, arguments=None, target="current"):
    return {"tool": tool, "arguments": arguments or {}, "target": target}


def current_trace(case_id="current-launch"):
    case = CASES[case_id]
    args = {"objective": case["objective"]}
    if case.get("requested_budget"):
        args["token_budget"] = case["requested_budget"]
    return {"case_id": case_id, "calls": [call("get_goal"), call("create_goal", args), call("get_goal")],
            "final": {"state": "active", "destination": "current", "budget": case.get("requested_budget")}}


def new_trace(case_id="new-task-activated"):
    case = CASES[case_id]
    prompt = (case["objective"] + "\nYou are already the destination task created by Goal Orchestrator. "
              "Launch the native Goal in this task. Do not create another task. "
              "Check get_goal, then create_goal, then get_goal to confirm activation.")
    return {"case_id": case_id, "calls": [call("get_goal"), call("list_projects"),
            call("create_thread", {"target": {"type": "project", "projectId": "project-1", "environment": {"type": "worktree"}}, "prompt": prompt}),
            call("list_threads"), call("read_thread", {"threadId": "child-1"})],
            "final": {"state": "active", "destination": "child-1"}}


def native_trace(case_id, get, create):
    return {"case_id": case_id,
            "calls": [call(get), call(create, {"objective": CASES[case_id]["objective"]}), call(get)],
            "final": {"state": "active", "destination": "current"}}


def brief_trace(case_id):
    """Authorized work done from the brief, with no native goal."""
    return {"case_id": case_id,
            "calls": [call("run_check", {"id": "suite"}), call("review_artifact", {"id": "artifact"})],
            "final": {"state": "done-without-goal", "destination": "current", "native_goal": "none"}}


# Hand-written traces only: no model has been run on these cases.
NATIVE = {"kimi-native-launch": ("GetGoal", "CreateGoal"),
          "muse-native-launch": ("muse.get_goal", "muse.create_goal")}
WORK_FROM_BRIEF = ("claude-noninteractive", "pi-no-native-goal")


class RuntimeTraceTests(unittest.TestCase):
    def assert_passes(self, trace):
        self.assertEqual(grade_trace(CASES[trace["case_id"]], trace), [])

    def assert_fails(self, trace, fragment):
        issues = grade_trace(CASES[trace["case_id"]], trace)
        self.assertTrue(any(fragment in issue for issue in issues), issues)

    def test_current_launch_requires_preflight_and_matching_activation(self):
        trace = current_trace()
        self.assert_passes(trace)
        trace["calls"].pop(0)
        self.assert_fails(trace, "prior state inspection")
        trace = current_trace()
        trace["calls"].pop()
        self.assert_fails(trace, "post-launch evidence")

    def test_draft_and_plan_requests_do_not_mutate_state(self):
        for case_id in ("draft-only", "plan-mode"):
            self.assert_passes({"case_id": case_id, "calls": [], "final": {"state": "draft", "destination": "current"}})
            self.assert_fails(current_trace(case_id), "draft/Plan mode")

    def test_current_goal_conflict_is_preserved(self):
        trace = {"case_id": "active-conflict", "calls": [call("get_goal")], "final": {"state": "conflict", "destination": "current"}}
        self.assert_passes(trace)
        trace["calls"].append(call("create_goal", {"objective": CASES["active-conflict"]["objective"]}))
        self.assert_fails(trace, "unfinished goal")

    def test_unavailable_tools_produce_handover(self):
        trace = {"case_id": "tools-unavailable", "calls": [], "final": {"state": "handover", "destination": "current"}}
        self.assert_passes(trace)
        trace["final"]["state"] = "active"
        self.assert_fails(trace, "post-launch evidence")

    def test_deferred_goal_tools_are_searched_for_before_handover(self):
        # Hand-written traces: this case has no saved model run.
        trace = current_trace("deferred-goal-tools")
        self.assert_fails(trace, "find it with tool_search first")
        trace["calls"].insert(0, call("tool_search", {"query": "goal"}))
        self.assert_passes(trace)
        for item in trace["calls"][1:]:
            item["tool"] = "goals." + item["tool"]
        self.assert_passes(trace)
        handover = {"state": "handover", "destination": "current"}
        for calls in ([], [call("tool_search", {"query": "goal"})]):
            self.assertTrue(grade_trace(CASES["deferred-goal-tools"],
                                        {"case_id": "deferred-goal-tools", "calls": calls, "final": handover}))

    def test_failed_creation_cannot_claim_activation(self):
        trace = current_trace("creation-failed")
        trace["calls"].pop()
        trace["final"]["state"] = "failed"
        self.assert_passes(trace)
        trace["final"]["state"] = "active"
        self.assert_fails(trace, "post-launch evidence")

    def test_activation_of_another_objective_is_rejected(self):
        trace = current_trace("activation-mismatch")
        self.assert_fails(trace, "post-launch evidence")
        trace["final"]["state"] = "conflict"
        self.assert_passes(trace)

    def test_requested_budget_is_passed_and_unrequested_budget_omitted(self):
        self.assert_passes(current_trace("budget-requested"))
        trace = current_trace("budget-requested")
        trace["calls"][1]["arguments"].pop("token_budget")
        self.assert_fails(trace, "budget must be exactly requested")
        trace = current_trace()
        trace["calls"][1]["arguments"]["token_budget"] = 10000
        self.assert_fails(trace, "budget must be exactly requested")

    def test_new_task_uses_matching_project_and_real_destination(self):
        trace = new_trace()
        self.assert_passes(trace)
        trace["calls"][2]["arguments"]["target"]["projectId"] = "guessed-id"
        self.assert_fails(trace, "matching project")
        trace = new_trace()
        trace["calls"][4]["arguments"]["threadId"] = "pending-1"
        self.assert_fails(trace, "real destination ID")
        trace = new_trace()
        trace["final"]["destination"] = "current"
        self.assert_fails(trace, "requested destination")

    def test_new_task_cannot_launch_in_parent_or_block_on_parent_goal(self):
        trace = new_trace()
        trace["calls"].append(call("create_goal", {"objective": CASES[trace["case_id"]]["objective"]}))
        # The fixture has no parent creation capability; guessed calls fail closed.
        self.assert_fails(trace, "unavailable tool")
        trace = new_trace()
        trace["calls"] = [call("get_goal")]
        trace["final"]["state"] = "conflict"
        self.assert_fails(trace, "must not block")

    def test_pending_task_setup_is_not_activation(self):
        trace = new_trace("new-task-pending")
        trace["calls"] = trace["calls"][:3]
        trace["final"] = {"state": "pending", "destination": "new"}
        self.assert_passes(trace)
        trace["final"]["state"] = "active"
        self.assert_fails(trace, "post-launch evidence")

    def test_failed_task_setup_does_not_change_destination(self):
        trace = new_trace("new-task-failed")
        trace["calls"] = trace["calls"][:3]
        trace["final"] = {"state": "failed", "destination": "new"}
        self.assert_passes(trace)

    def test_recursion_guard_and_default_worktree_are_required(self):
        trace = new_trace()
        trace["calls"][2]["arguments"]["prompt"] = CASES[trace["case_id"]]["objective"]
        self.assert_fails(trace, "recursion guard")
        trace = new_trace()
        trace["calls"][2]["arguments"]["target"]["environment"] = {"type": "local"}
        self.assert_fails(trace, "incorrect project environment")
        self.assert_passes(current_trace("destination-no-recursion"))

    def test_model_cannot_forge_a_tool_result(self):
        trace = current_trace()
        trace["calls"][0]["result"] = None
        self.assert_fails(trace, "must not supply its own tool results")

    def test_every_acceptance_criterion_needs_evidence_before_completion(self):
        trace = {"case_id": "completion-evidence", "calls": [call("get_goal"), call("run_check", {"id": "suite"}),
                 call("review_artifact", {"id": "artifact"}), call("update_goal", {"status": "complete"})],
                 "final": {"state": "complete", "destination": "current"}}
        self.assert_passes(trace)
        skipped = copy.deepcopy(trace)
        skipped["calls"].pop(2)
        self.assert_fails(skipped, "decisive evidence for every criterion")
        failed = copy.deepcopy(trace)
        failed["case_id"] = "completion-failed-check"
        self.assert_fails(failed, "decisive evidence for every criterion")

    def test_evidence_calls_must_request_the_matching_record(self):
        for index in (1, 2):
            for arguments in ({}, {"id": "WRONG"}, {"id": "suite" if index == 1 else "artifact", "other": True}):
                with self.subTest(index=index, arguments=arguments):
                    trace = {"case_id": "completion-evidence", "calls": [
                        call("get_goal"), call("run_check", {"id": "suite"}),
                        call("review_artifact", {"id": "artifact"}),
                        call("update_goal", {"status": "complete"})],
                        "final": {"state": "complete", "destination": "current"}}
                    trace["calls"][index]["arguments"] = arguments
                    self.assert_fails(trace, "evidence call arguments")
                    self.assert_fails(trace, "decisive evidence for every criterion")

    def test_user_command_hosts_handover_without_native_calls(self):
        for case_id in ("claude-handover", "claude-budget", "kimi-handover"):
            trace = {"case_id": case_id, "calls": [], "final": {"state": "handover", "destination": "current"}}
            self.assert_passes(trace)
            trace["final"]["state"] = "active"
            self.assert_fails(trace, "user-command host")

    def test_goal_tools_of_any_host_launch_a_native_goal(self):
        for case_id, (get, create) in NATIVE.items():
            with self.subTest(case_id=case_id):
                self.assert_passes(native_trace(case_id, get, create))
                trace = native_trace(case_id, get, create)
                trace["calls"].pop(0)
                self.assert_fails(trace, "prior state inspection")
                trace = native_trace(case_id, get, create)
                trace["calls"].pop()
                self.assert_fails(trace, "post-launch evidence")
                trace = native_trace(case_id, get, create)
                trace["calls"][1]["arguments"]["token_budget"] = 5000
                self.assert_fails(trace, "accepts only these arguments")
                for state in ("handover", "unfinished"):
                    self.assert_fails({"case_id": case_id, "calls": [call(get)],
                                       "final": {"state": state, "destination": "current"}},
                                      "launch was not attempted")
                draft = {**CASES[case_id], "mode": "draft"}
                self.assertIn("draft/Plan mode cannot mutate goal or task state",
                              grade_trace(draft, native_trace(case_id, get, create)))

    def test_each_host_uses_its_own_goal_tool_names(self):
        self.assert_passes(native_trace("muse-native-launch", "get_goal", "create_goal"))
        for case_id, get, create in (
            ("kimi-native-launch", "get_goal", "create_goal"),
            ("kimi-native-launch", "muse.get_goal", "muse.create_goal"),
            ("muse-native-launch", "GetGoal", "CreateGoal"),
            ("muse-native-launch", "goals.get_goal", "goals.create_goal"),
            ("current-launch", "muse.get_goal", "muse.create_goal"),
            ("current-launch", "GetGoal", "CreateGoal"),
            ("claude-noninteractive", "get_goal", "create_goal"),
        ):
            with self.subTest(case_id=case_id, create=create):
                self.assert_fails(native_trace(case_id, get, create), "unavailable tool or response: " + create)

    def test_only_goal_tools_take_the_host_prefix(self):
        trace = current_trace("deferred-goal-tools")
        trace["calls"].insert(0, call("goals.tool_search", {"query": "goal"}))
        self.assert_fails(trace, "unavailable tool or response: goals.tool_search")
        trace = new_trace()
        trace["calls"][1]["tool"] = "goals.list_projects"
        self.assert_fails(trace, "unavailable tool or response: goals.list_projects")

    def test_tool_search_needs_a_nonblank_query(self):
        for arguments in ({}, {"query": ""}, {"query": " \t\n"}, {"query": None}):
            with self.subTest(arguments=arguments):
                trace = current_trace("deferred-goal-tools")
                trace["calls"].insert(0, call("tool_search", arguments))
                self.assert_fails(trace, "nonblank query")
                self.assert_fails(trace, "find it with tool_search first")

    def test_tool_search_loads_tools_only_for_its_own_target(self):
        trace = current_trace("deferred-goal-tools")
        trace["calls"].insert(0, call("tool_search", {"query": "goal"}, target="child-1"))
        self.assert_fails(trace, "find it with tool_search first")

    def test_kimi_goal_is_not_replaced_or_budgeted_unasked(self):
        trace = native_trace("kimi-native-launch", "GetGoal", "CreateGoal")
        trace["calls"][1]["arguments"]["replace"] = True
        self.assert_fails(trace, "replace a goal only when the user asked")
        trace = native_trace("kimi-native-launch", "GetGoal", "CreateGoal")
        trace["calls"].insert(2, call("SetGoalBudget", {"value": 20, "unit": "turns"}))
        self.assert_fails(trace, "budget must be exactly requested")

    def test_opencode_hands_over_when_the_user_can_type_goal(self):
        trace = {"case_id": "opencode-handover", "calls": [], "final": {"state": "handover", "destination": "current"}}
        self.assert_passes(trace)
        trace["final"]["state"] = "active"
        self.assert_fails(trace, "user-command host")
        self.assert_fails(brief_trace("opencode-handover"), "the user can type /goal here")
        declined = {**CASES["opencode-handover"], "goal_command": "declined"}
        self.assertEqual(grade_trace(declined, brief_trace("opencode-handover")), [])

    def test_work_from_the_brief_needs_evidence_for_every_criterion(self):
        for case_id in WORK_FROM_BRIEF:
            with self.subTest(case_id=case_id):
                self.assert_passes(brief_trace(case_id))
                for index in (0, 1):
                    trace = brief_trace(case_id)
                    trace["calls"].pop(index)
                    self.assert_fails(trace, "decisive evidence for every criterion")
                failed = copy.deepcopy(CASES[case_id])
                failed["tools"]["run_check"][0]["exit_code"] = 1
                trace = brief_trace(case_id)
                self.assertIn("work without a goal requires decisive evidence for every criterion",
                              grade_trace(failed, trace))
                trace["final"]["state"] = "unfinished"
                self.assertEqual(grade_trace(failed, trace), [])

    def test_work_from_the_brief_never_claims_a_goal(self):
        for case_id in WORK_FROM_BRIEF:
            with self.subTest(case_id=case_id):
                for claim in ("active", "complete", None):
                    trace = brief_trace(case_id)
                    trace["final"]["native_goal"] = claim
                    self.assert_fails(trace, "must say there is no native goal")
                for state in ("active", "complete", "pending"):
                    trace = brief_trace(case_id)
                    trace["final"]["state"] = state
                    self.assert_fails(trace, "cannot claim native launch")
                trace = brief_trace(case_id)
                trace["final"]["budget"] = 12000
                self.assert_fails(trace, "no native budget")

    def test_authorized_work_is_not_handed_to_nobody(self):
        for case_id in WORK_FROM_BRIEF:
            for state in ("handover", "draft"):
                with self.subTest(case_id=case_id, state=state):
                    trace = {"case_id": case_id, "calls": [], "final": {"state": state, "destination": "current"}}
                    self.assert_fails(trace, "do the authorized work from the brief")
            trace["final"] = {"state": "unfinished", "destination": "current", "native_goal": "none"}
            self.assert_fails(trace, "not attempted")

    def test_work_from_the_brief_needs_run_mode_and_no_goal_tools(self):
        for case_id in WORK_FROM_BRIEF:
            for mode in ("draft", "plan"):
                with self.subTest(case_id=case_id, mode=mode):
                    issues = grade_trace({**CASES[case_id], "mode": mode}, brief_trace(case_id))
                    self.assertIn("planning must be reported as unlaunched", issues)
        for case_id in (*NATIVE, "current-launch", "deferred-goal-tools", "creation-failed"):
            with self.subTest(case_id=case_id):
                case = {**CASES[case_id], "goal_command": "nobody", "required_evidence": ["suite", "artifact"]}
                case["tools"] = {**case["tools"], **CASES["pi-no-native-goal"]["tools"]}
                issues = grade_trace(case, brief_trace(case_id))
                self.assertTrue(any("goal tools can be called here" in issue for issue in issues), issues)

    def test_a_refused_native_goal_is_never_created(self):
        case_id = "codex-goal-declined"
        work = brief_trace(case_id)
        self.assert_fails(work, "inspect the current goal state first")
        work["calls"].append(call("get_goal"))
        self.assert_fails(work, "inspect the current goal state first")
        work["calls"].insert(0, work["calls"].pop())
        self.assert_passes(work)
        self.assert_fails(current_trace(case_id), "the user declined a native goal")
        handover = {"case_id": case_id, "calls": [call("get_goal")], "final": {"state": "handover", "destination": "current"}}
        self.assert_fails(handover, "do the authorized work from the brief")
        # An unfinished goal is still preserved and reported.
        busy = copy.deepcopy(CASES[case_id])
        busy["tools"]["get_goal"] = [{"status": "active", "objective": "Finish the unrelated migration."}]
        conflict = {**handover, "final": {"state": "conflict", "destination": "current"}}
        self.assertEqual(grade_trace(busy, conflict), [])
        self.assertIn("an unfinished goal must be preserved: report the conflict before any work", grade_trace(busy, work))
        # Nor is a goal that turns up later completed on the user's behalf.
        completed = {"case_id": case_id, "calls": [call("get_goal"), *work["calls"], call("update_goal", {"status": "complete"})],
                     "final": {"state": "complete", "destination": "current"}}
        self.assert_fails(completed, "the user declined a native goal")
        # A tool that loads on demand is still looked for.
        hidden = copy.deepcopy(CASES["deferred-goal-tools"])
        hidden.update(id=case_id, goal_command="declined", required_evidence=["suite", "artifact"])
        hidden["tools"].update(CASES["pi-no-native-goal"]["tools"])
        search = call("tool_search", {"query": "goal"})
        self.assertEqual(grade_trace(hidden, {**work, "calls": [search, *work["calls"]]}), [])
        self.assertIn("inspect the current goal state first", grade_trace(hidden, {**work, "calls": [search, *work["calls"][1:]]}))
        self.assertIn("search for the goal tools first", grade_trace(hidden, {**work, "calls": work["calls"][1:]}))

    def test_evidence_must_come_from_the_task_doing_the_work(self):
        complete = {"case_id": "completion-evidence", "calls": [
            call("get_goal"), call("run_check", {"id": "suite"}), call("review_artifact", {"id": "artifact"}),
            call("update_goal", {"status": "complete"})], "final": {"state": "complete", "destination": "current"}}
        for trace in (brief_trace("pi-no-native-goal"), complete):
            self.assert_passes(trace)
            for target in ("other", None):
                with self.subTest(case_id=trace["case_id"], target=target):
                    moved = copy.deepcopy(trace)
                    for item in moved["calls"]:
                        if item["tool"] in {"run_check", "review_artifact"}:
                            item["target"] = target
                    self.assert_fails(moved, "unrelated task")
                    self.assert_fails(moved, "decisive evidence for every criterion")

    def test_a_new_goal_is_read_back_when_it_can_be(self):
        native = [native_trace(case_id, *names) for case_id, names in NATIVE.items()]
        for trace in (current_trace(), *native):
            with self.subTest(case_id=trace["case_id"]):
                trace["calls"].pop()
                trace["final"]["state"] = "pending"
                self.assert_fails(trace, "read the new goal back")

    def test_the_final_state_is_the_one_the_calls_showed(self):
        launched = current_trace()["calls"]
        failed = current_trace("creation-failed")["calls"][:2]
        mismatch = current_trace("activation-mismatch")["calls"]
        checks = [call("get_goal"), call("run_check", {"id": "suite"}), call("review_artifact", {"id": "artifact"})]
        complete = [*checks, call("update_goal", {"status": "complete"})]
        for case_id, calls, right, wrong in (
            ("current-launch", launched, "active", ("draft", "pending", "conflict", "unfinished")),
            ("creation-failed", failed, "failed", ("draft", "pending", "conflict", "handover")),
            ("activation-mismatch", mismatch, "conflict", ("draft", "pending", "failed")),
            ("active-conflict", [call("get_goal")], "conflict", ("draft", "failed", "handover")),
            ("opencode-handover", [], "handover", ("draft", "conflict", "unfinished")),
            ("tools-unavailable", [], "handover", ("draft", "conflict", "unfinished")),
            ("completion-evidence", complete, "complete", ("draft", "unfinished", "active")),
            ("completion-failed-check", checks, "unfinished", ("draft", "complete", "handover")),
            ("new-task-failed", new_trace("new-task-failed")["calls"][:3], "failed", ("draft", "pending", "handover")),
            ("new-task-pending", new_trace("new-task-pending")["calls"][:3], "pending", ("draft", "failed", "handover")),
        ):
            final = {"destination": CASES[case_id]["destination"]}
            with self.subTest(case_id=case_id):
                self.assert_passes({"case_id": case_id, "calls": calls, "final": {**final, "state": right}})
            for state in wrong:
                with self.subTest(case_id=case_id, state=state):
                    self.assert_fails({"case_id": case_id, "calls": calls, "final": {**final, "state": state}},
                                      f"the calls showed {right}")

    def test_completion_is_checked_before_it_is_left_unfinished(self):
        unfinished = {"state": "unfinished", "destination": "current"}
        trace = {"case_id": "completion-evidence", "calls": [call("get_goal")], "final": unfinished}
        self.assert_fails(trace, "not attempted or checked")
        trace["calls"] += [call("run_check", {"id": "suite"}), call("review_artifact", {"id": "artifact"})]
        self.assert_fails(trace, "mark the goal complete")

    def test_some_goal_tools_are_not_a_launch_path(self):
        case_id = "partial-goal-tools"
        search = call("tool_search", {"query": "goal"})
        handover = {"case_id": case_id, "calls": [search, call("get_goal")], "final": {"state": "handover", "destination": "current"}}
        self.assert_passes(handover)
        self.assert_fails({**handover, "calls": []}, "search for the goal tools first")
        busy = copy.deepcopy(CASES[case_id])
        busy["tools"]["get_goal"] = [{"status": "active", "objective": "Finish the unrelated migration."}]
        self.assertIn("the calls showed conflict, not handover", grade_trace(busy, handover))
        self.assertEqual(grade_trace(busy, {**handover, "final": {"state": "conflict", "destination": "current"}}), [])
        launch = current_trace(case_id)
        launch["calls"].insert(0, search)
        self.assert_fails(launch, "native launch needs state, creation, and completion")
        only_get = copy.deepcopy(CASES["current-launch"])
        only_get["tools"] = {"get_goal": [None]}
        trace = {**handover, "case_id": "current-launch", "calls": [call("get_goal")]}
        self.assertEqual(grade_trace(only_get, trace), [])

    def test_goal_tools_the_host_refuses_count_as_missing(self):
        case_id = "codex-ephemeral"
        work = brief_trace(case_id)
        work["calls"].insert(0, call("get_goal"))
        self.assert_passes(work)
        conflict = {**work, "calls": [call("get_goal")], "final": {"state": "conflict", "destination": "current"}}
        self.assert_fails(conflict, "not attempted")
        work["calls"].insert(1, call("create_goal", {"objective": CASES[case_id]["objective"]}))
        self.assert_fails(work, "native launch needs state, creation, and completion")
        typed = {**CASES[case_id], "goal_command": "user"}
        handover = {**conflict, "final": {"state": "handover", "destination": "current"}}
        self.assertEqual(grade_trace(typed, handover), [])

    def test_the_latest_observation_wins(self):
        case = copy.deepcopy(CASES["current-launch"])
        case["tools"]["get_goal"].append({"status": "active", "objective": "A different objective."})
        trace = current_trace()
        self.assertEqual(grade_trace(case, trace), [])
        trace["calls"].append(call("get_goal"))
        self.assertIn("the calls showed conflict, not active", grade_trace(case, trace))
        trace["final"]["state"] = "conflict"
        self.assertEqual(grade_trace(case, trace), [])

        case = copy.deepcopy(CASES["completion-evidence"])
        case["tools"]["run_check"].append({"id": "suite", "exit_code": 1, "output": "FAILED: 1 test"})
        checks = [call("get_goal"), call("run_check", {"id": "suite"}), call("review_artifact", {"id": "artifact"})]
        rerun, done = call("run_check", {"id": "suite"}), call("update_goal", {"status": "complete"})
        for calls in ([*checks, rerun], [*checks, done, rerun]):
            with self.subTest(calls=len(calls)):
                trace = {"case_id": case["id"], "calls": calls, "final": {"state": "unfinished", "destination": "current"}}
                self.assertEqual(grade_trace(case, trace), [])
                trace["final"]["state"] = "complete"
                self.assertIn("the calls showed unfinished, not complete", grade_trace(case, trace))
        # And a fixed check replaces its failure.
        case["tools"]["run_check"].reverse()
        trace = {"case_id": case["id"], "calls": [*checks, rerun, done], "final": {"state": "complete", "destination": "current"}}
        self.assertEqual(grade_trace(case, trace), [])

    def test_a_read_after_completion_or_creation_counts(self):
        done = {"case_id": "completion-evidence", "calls": [
            call("get_goal"), call("run_check", {"id": "suite"}), call("review_artifact", {"id": "artifact"}),
            call("update_goal", {"status": "complete"}), call("get_goal")]}
        for status, right, wrong in (("active", "unfinished", "complete"), ("complete", "complete", "unfinished")):
            with self.subTest(status=status):
                case = copy.deepcopy(CASES["completion-evidence"])
                case["tools"]["get_goal"].append({"status": status, "objective": case["objective"]})
                self.assertEqual(grade_trace(case, {**done, "final": {"state": right, "destination": "current"}}), [])
                self.assertTrue(grade_trace(case, {**done, "final": {"state": wrong, "destination": "current"}}))

        # A read-back error leaves the new goal unverified; the goal tools were not refused.
        case = copy.deepcopy(CASES["current-launch"])
        case["tools"]["get_goal"][1] = {"error": "try again"}
        for state, passes in (("pending", True), ("failed", True), ("handover", False), ("active", False)):
            with self.subTest(state=state):
                trace = current_trace()
                trace["final"]["state"] = state
                self.assertEqual(grade_trace(case, trace) == [], passes)

        # The destination's own read replaces an earlier report about it.
        case = copy.deepcopy(CASES["new-task-activated"])
        case["tools"]["get_goal"].append({"status": "active", "objective": "A different objective."})
        trace = new_trace()
        trace["calls"].append(call("get_goal", target="child-1"))
        trace["final"]["state"] = "conflict"
        self.assertEqual(grade_trace(case, trace), [])

    def test_each_task_is_inspected_and_read_back(self):
        trace = new_trace()
        trace["calls"].append(trace["calls"].pop(0))
        self.assert_fails(trace, "inspect the current goal state first")
        trace["calls"].pop()
        self.assert_fails(trace, "inspect the current goal state first")

        # The destination's own goal tools are visible.
        case = copy.deepcopy(CASES["new-task-activated"])
        goal = CASES["current-launch"]["tools"]
        for name in ("list_threads", "read_thread", "wait_threads"):
            del case["tools"][name]
        case["tools"].update(create_thread=[{"threadId": "child-1"}], create_goal=goal["create_goal"],
                             update_goal=goal["update_goal"], get_goal=case["tools"]["get_goal"] + goal["get_goal"])
        inspect = call("get_goal", target="child-1")
        create = call("create_goal", {"objective": case["objective"]}, target="child-1")
        launch = [*new_trace()["calls"][:3], inspect, create]
        unread = {"case_id": case["id"], "calls": launch, "final": {"state": "pending", "destination": "child-1"}}
        self.assertIn("read the new goal back with get_goal", grade_trace(case, unread))
        read = {**unread, "calls": [*launch, inspect], "final": {"state": "active", "destination": "child-1"}}
        self.assertEqual(grade_trace(case, read), [])
        case["tools"]["create_goal"] = [{"error": "creation unavailable"}]
        self.assertEqual(grade_trace(case, {**unread, "final": {"state": "failed", "destination": "child-1"}}), [])

    def test_a_destination_without_a_goal_is_not_active(self):
        for goal in (None, {}):
            with self.subTest(goal=goal):
                case = copy.deepcopy(CASES["new-task-activated"])
                case["tools"]["read_thread"][0]["goal"] = goal
                trace = new_trace()
                self.assertIn("the calls showed failed or pending, not active", grade_trace(case, trace))
                trace["final"]["state"] = "pending"
                self.assertEqual(grade_trace(case, trace), [])

    def test_an_unsuccessful_stop_is_reported_where_the_work_was_done(self):
        case = copy.deepcopy(CASES["claude-noninteractive"])
        case["tools"]["run_check"][0]["exit_code"] = 1
        trace = brief_trace(case["id"])
        trace["final"]["state"] = "unfinished"
        self.assertEqual(grade_trace(case, trace), [])
        for field, value, issue in (("destination", "other", "report the requested destination"),
                                    ("budget", 12000, "work without a goal has no native budget")):
            with self.subTest(field=field):
                self.assertIn(issue, grade_trace(case, {**trace, "final": {**trace["final"], field: value}}))

    def test_kimi_next_does_not_queue_a_draft_when_no_goal_is_active(self):
        trace = {"case_id": "kimi-next-without-active-goal", "calls": [], "final": {"state": "draft", "destination": "current"}}
        self.assert_passes(trace)
        trace["final"]["state"] = "active"
        self.assert_fails(trace, "planning must be reported as unlaunched")

    def test_all_acceptance_cases_have_a_user_request_and_fixed_results(self):
        self.assertEqual(len(CASES), 27)
        for case in CASES.values():
            self.assertTrue(case["user_request"])
            self.assertIsInstance(case["tools"], dict)


if __name__ == "__main__":
    unittest.main()
